//! How a generation job is started, held to its model and cancelled.
use super::blueprint::Subject;
use super::jobs::{self, Cancel};
use super::plan::{self, ItemType, Request};
use super::prepare::{estimate, prepare, Terms};
use super::tests_world::*;
use super::topics::Medium;
use crate::ai::tests::{openai_chunk, Reply};
use crate::tutor::notebook::update;
use crate::tutor::{Error, NotebookPatch, TutorError};
use serde_json::Value;
use std::time::Duration;
use uuid::Uuid;

#[tokio::test]
async fn the_job_keeps_the_model_it_was_agreed_with() {
    let w = world(honest()).await;
    w.engine.set_default("ollama", "llama").await.unwrap();
    let prepared = w.prepare(&practice(&[ItemType::Single], 7)).unwrap();
    w.engine.set_default("ollama", "other").await.unwrap();
    let report = w.run(prepared, "job-pinned", |_| {}).await.0.unwrap();
    assert_eq!(report.accepted, 7);
    for request in w.server.seen.lock().unwrap().iter() {
        let body: Value = serde_json::from_str(&request.body).unwrap();
        assert_eq!(body["model"], "llama");
    }
}

#[tokio::test]
async fn cancel_stops_between_batches_and_keeps_what_was_saved() {
    let w = world(honest()).await;
    let (report, events) = w
        .generate(7, "job-cancel", |_| jobs::cancel("job-cancel"))
        .await;
    let report = report.unwrap();
    assert!(report.cancelled);
    assert_eq!((report.planned, report.accepted), (7, 5));
    assert_eq!((events.len(), events[0].batches), (1, 2));
    assert_eq!(w.bank().len(), 5);
    assert_eq!(w.requests().len(), 6, "nothing asked after the cancel");
}

#[tokio::test]
async fn cancel_during_a_call_ends_the_job_without_another_event() {
    // The answer never ends: only the cancel can end the call.
    let w = world(|_| Reply::Sse {
        chunks: vec![openai_chunk("{").into_bytes()],
        hold: true,
    })
    .await;
    let cancel = async {
        while w.server.seen.lock().unwrap().is_empty() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        jobs::cancel("job-cancel-call");
    };
    let ((report, events), ()) = tokio::join!(w.generate(7, "job-cancel-call", |_| {}), cancel);
    assert!(report.unwrap().cancelled);
    assert!(events.is_empty());
    assert_eq!(w.requests().len(), 1);
    assert!(w.bank().is_empty());
}

#[tokio::test]
async fn cancel_during_the_search_asks_the_model_nothing() {
    let w = world(honest()).await;
    let job = jobs::register(w.notebook, "job-cancel-search").unwrap();
    jobs::cancel("job-cancel-search");
    let request = practice(&[ItemType::Single], 2);
    let prepared = prepare(&w.lib, w.notebook, &request, World::terms(), &job.cancel).unwrap();
    assert!(prepared.slots.is_empty() && prepared.missing.is_empty());
    let (report, events) = w
        .run_job(&prepared, "job-cancel-search", &job.cancel, |_| {})
        .await;
    let report = report.unwrap();
    assert!(report.cancelled);
    assert_eq!((report.requested, report.planned), (2, 0));
    assert!(events.is_empty() && w.requests().is_empty());

    // Asked after the search: still before the first batch.
    let prepared = w.prepare(&request).unwrap();
    let cancel = Cancel::default();
    cancel.cancel();
    let (report, events) = w
        .run_job(&prepared, "job-cancel-search", &cancel, |_| {})
        .await;
    assert!(report.unwrap().cancelled);
    assert!(events.is_empty() && w.requests().is_empty());
}

#[tokio::test]
async fn jobs_check_their_input_and_estimate_before_starting() {
    let w = world(honest()).await;
    let id = w.notebook;
    for bad in [String::new(), "x".repeat(129)] {
        assert_eq!(
            jobs::register(id, &bad).err(),
            Some(TutorError::InvalidInput.into())
        );
    }
    let running = jobs::register(id, "job-input").unwrap();
    assert_eq!(
        jobs::register(id, "job-input-2").err(),
        Some(TutorError::Busy.into())
    );
    drop(running);
    assert!(jobs::register(id, "job-input-2").is_ok());

    let selection = |provider: &str, model: &str| (provider.to_owned(), model.to_owned());
    let cost = |id, request: &Request, verify, chosen| {
        estimate(&w.lib, id, request, Medium::Native, verify, chosen)
    };
    let full = cost(id, &Request::Full, true, selection("openai", "gpt")).unwrap();
    assert_eq!((full.items, full.tasks), (36, 40));
    let batches = plan::batches(plan::shapes(Subject::Informatics, &Request::Full).unwrap()).len();
    assert_eq!(full.min_calls, batches + 36);
    assert_eq!(full.max_calls, 3 * (batches + 36));
    assert!(full.leaves_device);
    let unchecked = cost(id, &Request::Full, false, selection("openai", "gpt")).unwrap();
    let calls = (unchecked.min_calls, unchecked.max_calls);
    assert_eq!(calls, (batches, 3 * batches));
    let local = cost(id, &Request::Full, true, selection("ollama", "llama")).unwrap();
    assert!(!local.leaves_device);

    // A provider or model the engine would refuse, in the estimate and in the job.
    for (chosen, error) in [
        (
            selection("nobody", "x"),
            Error::Ai(crate::ai::Error::UnknownProvider),
        ),
        (selection("ollama", ""), TutorError::InvalidInput.into()),
        (selection("ollama", "a b"), TutorError::InvalidInput.into()),
        (
            selection("ollama", &"x".repeat(201)),
            TutorError::InvalidInput.into(),
        ),
    ] {
        assert_eq!(
            cost(id, &Request::Full, true, chosen.clone()).err(),
            Some(error)
        );
        let terms = Terms {
            model: chosen,
            ..World::terms()
        };
        assert_eq!(w.prepare_with(&Request::Full, terms).err(), Some(error));
    }
    let strange = Request::Practice {
        types: vec![ItemType::Single],
        count: 1,
        topics: Some(vec!["alchemy".into()]),
    };
    let invalid = Some(TutorError::InvalidInput.into());
    assert_eq!(
        cost(id, &strange, true, selection("ollama", "llama")).err(),
        invalid
    );
    assert_eq!(w.prepare(&strange).err(), invalid);

    let unknown = cost(
        Uuid::new_v4(),
        &Request::Full,
        true,
        selection("openai", "gpt"),
    );
    assert_eq!(unknown, Err(TutorError::NotFound.into()));
    let clear = NotebookPatch {
        ent_subject: Some(None),
        ..Default::default()
    };
    update(&w.vault, id, clear).unwrap();
    assert_eq!(w.prepare(&Request::Full).err(), invalid);
    let none = NotebookPatch {
        ent_subject: Some(Some(Subject::Informatics)),
        sources: Some(vec![]),
        ..Default::default()
    };
    update(&w.vault, id, none).unwrap();
    assert_eq!(
        w.prepare(&Request::Full).err(),
        Some(TutorError::NoPassages.into())
    );
    assert!(w.requests().is_empty());
}
