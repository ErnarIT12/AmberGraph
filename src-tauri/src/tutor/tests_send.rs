//! The tutor end to end: a real vault and index, the mock model server, files on disk.
use super::chats::{self, ChatSummary, Mode, Role};
use super::notebook::{self, update};
use super::prompt::system;
use super::send::{finish, prepare, send, TutorEvent};
use super::{Error, NotebookPatch, TutorError};
use crate::ai::{
    boundary::testing::code,
    tests::{fixture, mock, openai_chunk, sse, Fixture, Mock, Reply},
    Engine, StopReason,
};
use crate::library::{tests::indexed_vault, Library};
use serde_json::Value;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};
use tempfile::TempDir;
use uuid::Uuid;

const ANSWER: [&str; 3] = [
    "A derivative is the slope [1]",
    " of the tangent.\n<prefer",
    "ence>student prefers short sessions</preference>",
];

fn streaming(chunks: &[&str]) -> Reply {
    let mut chunks: Vec<Vec<u8>> = chunks
        .iter()
        .map(|c| openai_chunk(c).into_bytes())
        .collect();
    chunks.push(b"data: [DONE]\n\n".to_vec());
    Reply::Sse {
        chunks,
        hold: false,
    }
}

struct World {
    _temp: TempDir,
    _fx: Fixture,
    lib: Library,
    vault: PathBuf,
    engine: Arc<Engine>,
    server: Mock,
    /// Has the calculus note as its only source.
    calc: Uuid,
    /// Has no sources.
    bare: Uuid,
    calc_doc: Uuid,
    history_doc: Uuid,
}

async fn world(reply: Reply, default_model: bool) -> World {
    let (temp, lib, docs) = indexed_vault(&[
        (
            "calculus.md",
            "A derivative is the slope of the tangent line to a curve. The integral is the area.",
        ),
        (
            "history.md",
            "The Silk Road joined China and Europe by trade.",
        ),
    ]);
    let vault = lib.vault_root().unwrap();
    let doc = |title: &str| docs.iter().find(|d| d.0 == title).unwrap().1;
    let calc = notebook::create(&vault, "Calculus").unwrap();
    let patch = NotebookPatch {
        goal: Some("End-term exam".into()),
        exam_date: Some(Some("2026-12-15".into())),
        sources: Some(vec![doc("calculus")]),
        ..Default::default()
    };
    update(&vault, calc.id, patch).unwrap();
    let bare = notebook::create(&vault, "Empty").unwrap();
    let server = mock(vec![("/chat/completions", reply)]).await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    if default_model {
        engine.set_default("ollama", "llama").await.unwrap();
    }
    World {
        _temp: temp,
        _fx: fx,
        lib,
        vault,
        engine,
        server,
        calc: calc.id,
        bare: bare.id,
        calc_doc: doc("calculus"),
        history_doc: doc("history"),
    }
}

impl World {
    async fn say(
        &self,
        notebook: Uuid,
        chat: Option<&str>,
        message: &str,
        request_id: &str,
    ) -> (super::Result<ChatSummary>, Vec<TutorEvent>) {
        self.say_with(notebook, chat, message, request_id, None, None)
            .await
    }

    async fn say_with(
        &self,
        notebook: Uuid,
        chat: Option<&str>,
        message: &str,
        request_id: &str,
        source_ids: Option<&[Uuid]>,
        mode: Option<Mode>,
    ) -> (super::Result<ChatSummary>, Vec<TutorEvent>) {
        let events = Mutex::new(Vec::new());
        let prepared = match prepare(&self.lib, notebook, chat, message, source_ids, mode) {
            Ok(prepared) => prepared,
            Err(e) => return (Err(e), vec![]),
        };
        let lib = &self.lib;
        let result = send(
            &self.engine,
            request_id,
            |e| events.lock().unwrap().push(e),
            prepared,
            |p, o| async move { finish(lib, p, o) },
        )
        .await;
        (result, events.into_inner().unwrap())
    }

    fn request(&self, index: usize) -> Vec<(String, String)> {
        let body: Value =
            serde_json::from_str(&self.server.seen.lock().unwrap()[index].body).unwrap();
        body["messages"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| {
                (
                    m["role"].as_str().unwrap().into(),
                    m["content"].as_str().unwrap().into(),
                )
            })
            .collect()
    }

    fn requests(&self) -> usize {
        self.server.seen.lock().unwrap().len()
    }
}

fn shown(events: &[TutorEvent]) -> String {
    events
        .iter()
        .filter_map(|e| match e {
            TutorEvent::Delta { text } => Some(text.as_str()),
            _ => None,
        })
        .collect()
}

#[tokio::test]
async fn a_message_is_answered_from_the_sources_streamed_and_saved() {
    let w = world(streaming(&ANSWER), true).await;
    let (result, events) = w.say(w.calc, None, "What is a derivative?", "r1").await;
    let summary = result.unwrap();

    // Sources first, then deltas, then done; the preference line never reaches the student.
    let TutorEvent::Sources { items } = &events[0] else {
        panic!("{events:?}")
    };
    assert_eq!(items.len(), 1);
    assert_eq!((items[0].n, items[0].document_id), (1, w.calc_doc));
    assert_eq!(items[0].title, "calculus");
    assert!(items[0].quote.starts_with("A derivative is the slope"));
    assert!(items[0].end_utf16 > items[0].start_utf16);
    assert!(events[1..events.len() - 1]
        .iter()
        .all(|e| matches!(e, TutorEvent::Delta { .. })));
    assert!(events.len() > 3, "{events:?}");
    assert_eq!(
        events.last(),
        Some(&TutorEvent::Done {
            stop_reason: StopReason::EndTurn
        })
    );
    assert_eq!(
        shown(&events).trim(),
        "A derivative is the slope [1] of the tangent."
    );

    // What the model was sent.
    let request = w.request(0);
    assert_eq!(request[0], ("system".into(), system(Mode::Tutor)));
    let context = &request[1].1;
    assert!(context.contains("Goal: End-term exam"), "{context}");
    assert!(context.contains("Exam date: 2026-12-15"), "{context}");
    assert!(
        context.contains("[1] (calculus) A derivative is the slope"),
        "{context}"
    );
    assert!(
        !context.contains("Silk Road"),
        "only the notebook's sources are searched"
    );
    // The context and the question reach the model as one user turn.
    assert_eq!(request[1].0, "user");
    assert!(
        context.ends_with(&format!(
            "<student_message-{0}>\nWhat is a derivative?\n</student_message-{0}>",
            code(context)
        )),
        "{context}"
    );
    assert_eq!(request.len(), 2);

    // What was saved.
    let chat = chats::load(&w.vault, w.calc, &summary.id).unwrap();
    assert_eq!(summary.title, "What is a derivative?");
    assert_eq!(chat.turns.len(), 2);
    assert_eq!(
        (chat.turns[0].role, chat.turns[0].text.as_str()),
        (Role::User, "What is a derivative?")
    );
    assert_eq!(chat.turns[1].role, Role::Tutor);
    assert_eq!(
        chat.turns[1].text,
        "A derivative is the slope [1] of the tangent."
    );
    assert_eq!(chat.turns[1].sources, *items);
    let nb = &notebook::load_all(&w.vault).unwrap()[0];
    assert_eq!(nb.preferences, ["student prefers short sessions"]);
}

#[tokio::test]
async fn a_follow_up_carries_the_history_and_searches_with_the_previous_message() {
    let w = world(streaming(&ANSWER), true).await;
    let first = w
        .say(w.calc, None, "What is a derivative?", "r1")
        .await
        .0
        .unwrap();
    // "and why?" alone matches nothing; with the previous question it finds the note.
    let (second, events) = w.say(w.calc, Some(&first.id), "and why?", "r2").await;
    assert_eq!(second.unwrap().id, first.id);
    assert!(matches!(&events[0], TutorEvent::Sources { items } if items.len() == 1));

    let request = w.request(1);
    let roles: Vec<_> = request.iter().map(|m| m.0.as_str()).collect();
    assert_eq!(roles, ["system", "user", "assistant", "user"]);
    assert_eq!(request[1].1, "What is a derivative?");
    assert_eq!(
        request[2].1,
        "A derivative is the slope [1] of the tangent."
    );
    assert!(request[3].1.contains("[1] (calculus)"));
    assert!(request[3].1.ends_with(&format!(
        "<student_message-{0}>
and why?
</student_message-{0}>",
        code(&request[3].1)
    )));

    let chat = chats::load(&w.vault, w.calc, &first.id).unwrap();
    assert_eq!(chat.turns.len(), 4);
    assert_eq!(chats::list(&w.vault, w.calc).unwrap().len(), 1);
    // The same preference twice is stored once.
    assert_eq!(
        notebook::load_all(&w.vault).unwrap()[0].preferences.len(),
        1
    );
}

#[tokio::test]
async fn a_notebook_without_sources_searches_nothing() {
    let w = world(streaming(&["Tell me your goal."]), true).await;
    let (result, events) = w.say(w.bare, None, "Help me study", "r1").await;
    let summary = result.unwrap();
    assert_eq!(events[0], TutorEvent::Sources { items: vec![] });
    assert!(w.request(0)[1].1.contains("No passages"));
    let chat = chats::load(&w.vault, w.bare, &summary.id).unwrap();
    assert!(chat.turns[1].sources.is_empty());
    assert!(chats::list(&w.vault, w.calc).unwrap().is_empty());
}

#[tokio::test]
async fn only_the_passages_an_answer_cites_are_kept_with_it() {
    let w = world(streaming(&["Nothing to cite here."]), true).await;
    let summary = w
        .say(w.calc, None, "What is a derivative?", "r1")
        .await
        .0
        .unwrap();
    let chat = chats::load(&w.vault, w.calc, &summary.id).unwrap();
    assert!(chat.turns[1].sources.is_empty());
    assert!(!std::fs::read_to_string(
        std::fs::read_dir(w.vault.join("Notebooks/Calculus/chats"))
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path()
    )
    .unwrap()
    .contains("## Sources"));
}

#[tokio::test]
async fn an_answer_out_of_tokens_inside_a_preference_drops_the_half_note() {
    let cut_off = openai_chunk("Done. <preference>stud")
        + "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"length\"}]}\n\ndata: [DONE]\n\n";
    let w = world(sse(&cut_off), true).await;
    let (result, events) = w.say(w.calc, None, "What is a derivative?", "r1").await;
    let chat = chats::load(&w.vault, w.calc, &result.unwrap().id).unwrap();
    assert_eq!(shown(&events), "Done. ");
    assert_eq!(chat.turns[1].text, "Done.");
    assert_eq!(
        events.last(),
        Some(&TutorEvent::Done {
            stop_reason: StopReason::MaxTokens
        })
    );
}

#[tokio::test]
async fn stopping_inside_a_preference_before_any_text_saves_nothing() {
    let partial = Reply::Sse {
        chunks: vec![openai_chunk("<preference>stud").into_bytes()],
        hold: true,
    };
    let w = world(partial, true).await;
    let stop = async {
        while w.requests() == 0 {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
        w.engine.cancel("r1");
    };
    let ((result, events), ()) =
        tokio::join!(w.say(w.calc, None, "What is a derivative?", "r1"), stop);
    assert_eq!(result.unwrap_err(), Error::Tutor(TutorError::Cancelled));
    assert_eq!(shown(&events), "");
    assert!(chats::list(&w.vault, w.calc).unwrap().is_empty());
}

#[tokio::test]
async fn a_preference_that_cannot_be_stored_does_not_fail_the_saved_exchange() {
    let w = world(streaming(&ANSWER), true).await;
    // A preference written by hand past the limit makes every preference patch invalid.
    let file = w.vault.join("Notebooks/Calculus/notebook.md");
    let text = std::fs::read_to_string(&file).unwrap();
    let long = format!("preferences:\n- {}", "x".repeat(301));
    let edited = text.replace("preferences: []", &long);
    assert_ne!(edited, text);
    std::fs::write(&file, edited).unwrap();
    let (result, events) = w.say(w.calc, None, "What is a derivative?", "r1").await;
    let summary = result.unwrap();
    assert_eq!(
        events.last(),
        Some(&TutorEvent::Done {
            stop_reason: StopReason::EndTurn
        })
    );
    let chat = chats::load(&w.vault, w.calc, &summary.id).unwrap();
    assert_eq!(chat.turns.len(), 2);
}

#[tokio::test]
async fn grouped_passages_and_unclosed_preference_text_survive_a_reload() {
    let answer = "Both readings [1, 2, 7]. <preference>unfinished";
    let w = world(streaming(&[answer]), true).await;
    update(
        &w.vault,
        w.calc,
        NotebookPatch {
            sources: Some(vec![w.calc_doc, w.history_doc]),
            ..Default::default()
        },
    )
    .unwrap();
    let (result, events) = w.say(w.calc, None, "derivative Silk Road", "r1").await;
    let chat = chats::load(&w.vault, w.calc, &result.unwrap().id).unwrap();
    let reply = &chat.turns[1];
    assert_eq!(shown(&events), answer);
    assert_eq!(reply.text, answer);
    assert_eq!(
        reply.sources.iter().map(|s| s.n).collect::<Vec<_>>(),
        [1, 2]
    );
    assert!(notebook::find(&w.vault, w.calc)
        .unwrap()
        .notebook
        .preferences
        .is_empty());
}

#[tokio::test]
async fn cancelling_keeps_what_was_written() {
    let partial = Reply::Sse {
        chunks: vec![openai_chunk("Partial answer [1]").into_bytes()],
        hold: true,
    };
    let w = world(partial, true).await;
    let stop = async {
        // The text has been streamed to the student once the server has seen the request
        // and the delta has had time to arrive.
        while w.requests() == 0 {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
        w.engine.cancel("r1");
    };
    let ((result, events), ()) =
        tokio::join!(w.say(w.calc, None, "What is a derivative?", "r1"), stop);
    let summary = result.unwrap();
    assert_eq!(
        events.last(),
        Some(&TutorEvent::Done {
            stop_reason: StopReason::Cancelled
        })
    );
    let chat = chats::load(&w.vault, w.calc, &summary.id).unwrap();
    assert_eq!(chat.turns[1].text, "Partial answer [1]");
    assert_eq!(chat.turns[1].sources.len(), 1);
}

#[tokio::test]
async fn cancelling_before_any_text_saves_nothing() {
    let silent = Reply::Sse {
        chunks: vec![],
        hold: true,
    };
    let w = world(silent, true).await;
    let stop = async {
        while w.requests() == 0 {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
        w.engine.cancel("r1");
    };
    let ((result, events), ()) =
        tokio::join!(w.say(w.calc, None, "What is a derivative?", "r1"), stop);
    assert_eq!(result.unwrap_err(), Error::Tutor(TutorError::Cancelled));
    assert!(matches!(events[0], TutorEvent::Sources { .. }));
    assert_eq!(
        events[1..],
        [TutorEvent::Done {
            stop_reason: StopReason::Cancelled
        }]
    );
    assert!(chats::list(&w.vault, w.calc).unwrap().is_empty());
}

#[tokio::test]
async fn failures_are_reported_and_nothing_is_saved() {
    // No default model chosen.
    let w = world(streaming(&ANSWER), false).await;
    let (result, events) = w.say(w.calc, None, "What is a derivative?", "r1").await;
    let error = Error::Ai(crate::ai::Error::NoModel);
    assert_eq!(result.unwrap_err(), error);
    assert!(matches!(events[0], TutorEvent::Sources { .. }));
    assert_eq!(events[1..], [TutorEvent::Error { error }]);
    assert!(chats::list(&w.vault, w.calc).unwrap().is_empty());
    assert_eq!(
        serde_json::to_value(&events[1]).unwrap(),
        serde_json::json!({"type": "error", "error": "no_model"})
    );

    // The server answers with an error.
    let w = world(Reply::Json(429, "{}".into()), true).await;
    let (result, events) = w.say(w.calc, None, "Hi there", "r1").await;
    assert_eq!(
        result.unwrap_err(),
        Error::Ai(crate::ai::Error::RateLimited)
    );
    assert!(matches!(events.last(), Some(TutorEvent::Error { .. })));
    assert!(chats::list(&w.vault, w.calc).unwrap().is_empty());
}

#[tokio::test]
async fn bad_input_is_refused_before_anything_is_sent() {
    let w = world(streaming(&ANSWER), true).await;
    let invalid = Error::Tutor(TutorError::InvalidInput);
    let not_found = Error::Tutor(TutorError::NotFound);
    for message in ["", "  \n ", &"x".repeat(8001)] {
        assert_eq!(
            w.say(w.calc, None, message, "r1").await.0.unwrap_err(),
            invalid
        );
    }
    assert_eq!(
        w.say(Uuid::new_v4(), None, "Hi", "r1").await.0.unwrap_err(),
        not_found
    );
    assert_eq!(
        w.say(w.calc, Some("00000000"), "Hi", "r1")
            .await
            .0
            .unwrap_err(),
        not_found
    );
    assert_eq!(
        w.say(w.calc, Some("../../x"), "Hi", "r1")
            .await
            .0
            .unwrap_err(),
        invalid
    );
    assert_eq!(w.requests(), 0);
}

#[test]
fn events_have_the_documented_shape() {
    let source = chats::Source {
        n: 1,
        document_id: Uuid::from_u128(1),
        title: "T".into(),
        quote: "q".into(),
        start_utf16: 2,
        end_utf16: 5,
        page: None,
        page_end: None,
    };
    let json = |e: TutorEvent| serde_json::to_value(e).unwrap();
    assert_eq!(
        json(TutorEvent::Sources {
            items: vec![source]
        }),
        serde_json::json!({"type": "sources", "items": [{
            "n": 1, "document_id": "00000000-0000-0000-0000-000000000001", "title": "T",
            "quote": "q", "start_utf16": 2, "end_utf16": 5
        }]})
    );
    assert_eq!(
        json(TutorEvent::Delta { text: "x".into() }),
        serde_json::json!({"type": "delta", "text": "x"})
    );
    assert_eq!(
        json(TutorEvent::Done {
            stop_reason: StopReason::MaxTokens
        }),
        serde_json::json!({"type": "done", "stop_reason": "max_tokens"})
    );
}

#[tokio::test]
async fn source_ids_narrow_the_search_and_must_belong_to_the_notebook() {
    let w = world(streaming(&ANSWER), true).await;
    let both = NotebookPatch {
        sources: Some(vec![w.calc_doc, w.history_doc]),
        excluded_sources: Some(vec![w.history_doc]),
        ..Default::default()
    };
    update(&w.vault, w.calc, both).unwrap();
    let silk = "Tell me about the Silk Road";
    // Default: the excluded source is skipped.
    let (_, events) = w.say(w.calc, None, silk, "r1").await;
    assert!(matches!(&events[0], TutorEvent::Sources { items }
        if items.iter().all(|s| s.document_id != w.history_doc)));
    // Chosen explicitly, it is searched.
    let (_, events) = w
        .say_with(w.calc, None, silk, "r2", Some(&[w.history_doc]), None)
        .await;
    assert!(matches!(&events[0], TutorEvent::Sources { items } if items.len() == 1));
    // An empty choice searches nothing.
    let (_, events) = w.say_with(w.calc, None, silk, "r3", Some(&[]), None).await;
    assert_eq!(events[0], TutorEvent::Sources { items: vec![] });
    // A document outside the notebook is refused.
    let (result, _) = w
        .say_with(w.calc, None, silk, "r4", Some(&[Uuid::new_v4()]), None)
        .await;
    assert_eq!(result.unwrap_err(), Error::Tutor(TutorError::InvalidInput));
}

#[tokio::test]
async fn the_mode_picks_the_prompt_and_sticks_to_the_chat() {
    let w = world(streaming(&ANSWER), true).await;
    let ask = |chat: Option<String>, id: &'static str, mode| {
        let w = &w;
        async move {
            w.say_with(
                w.calc,
                chat.as_deref(),
                "What is a derivative?",
                id,
                None,
                mode,
            )
            .await
            .0
            .unwrap()
        }
    };
    let first = ask(None, "r1", Some(Mode::Reference)).await;
    assert_eq!(first.mode, Mode::Reference);
    assert_eq!(w.request(0)[0].1, system(Mode::Reference));
    // No mode given: the chat's own.
    let again = ask(Some(first.id.clone()), "r2", None).await;
    assert_eq!(again.mode, Mode::Reference);
    assert_eq!(w.request(1)[0].1, system(Mode::Reference));
    // An explicit mode switches it and is remembered.
    let third = ask(Some(first.id.clone()), "r3", Some(Mode::Tutor)).await;
    assert_eq!(third.mode, Mode::Tutor);
    assert_eq!(w.request(2)[0].1, system(Mode::Tutor));
    assert_eq!(chats::list(&w.vault, w.calc).unwrap()[0].mode, Mode::Tutor);
}

#[tokio::test]
async fn a_follow_up_also_searches_with_the_last_answer() {
    let w = world(
        streaming(&["The second point is the Silk Road trade."]),
        true,
    )
    .await;
    let both = NotebookPatch {
        sources: Some(vec![w.calc_doc, w.history_doc]),
        ..Default::default()
    };
    update(&w.vault, w.calc, both).unwrap();
    let first = w
        .say(w.calc, None, "What is a derivative?", "r1")
        .await
        .0
        .unwrap();
    let (_, events) = w
        .say(w.calc, Some(&first.id), "explain the second point", "r2")
        .await;
    assert!(
        matches!(&events[0], TutorEvent::Sources { items }
            if items.iter().any(|s| s.document_id == w.history_doc)),
        "{events:?}"
    );
}

#[test]
fn the_query_stays_under_the_search_limit_at_any_input_size() {
    let big = "я".repeat(5000);
    let query = super::send::query_of(&big, &big, &big);
    assert!(query.len() <= 2000 && query.len() > 1900, "{}", query.len());
    assert!(crate::library::hybrid::MAX_QUERY >= query.len());
}

#[tokio::test]
async fn the_wire_prefix_repeats_from_the_third_turn() {
    let w = world(streaming(&ANSWER), true).await;
    let first = w
        .say(w.calc, None, "What is a derivative?", "r1")
        .await
        .0
        .unwrap();
    w.say(w.calc, Some(&first.id), "and why?", "r2")
        .await
        .0
        .unwrap();
    w.say(w.calc, Some(&first.id), "one more", "r3")
        .await
        .0
        .unwrap();
    let (second, third) = (w.request(1), w.request(2));
    // The second request still ends with the first question's own wrapper only in the
    // sense that the new message carries its context; the third repeats the second's
    // system prompt and history (everything before its last message) as plain turns.
    let history = &second[..second.len() - 1];
    assert_eq!(&third[..history.len()], history);
    // The second turn's question is a plain turn in the third request, without context.
    assert_eq!(third[history.len()].1, "and why?");
    assert_ne!(second.last(), third.get(history.len()));
    assert!(third.last().unwrap().1.contains("<context-"));
    // Each request has its own code; the system prompt stays the same bytes.
    assert_ne!(
        code(&second.last().unwrap().1),
        code(&third.last().unwrap().1)
    );
    assert_eq!(second[0], third[0]);
}
