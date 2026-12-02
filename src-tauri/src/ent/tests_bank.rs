//! The item bank: repeats, replacement, staleness, and what may change under a running job.
use super::bank::{self, Target};
use super::blueprint::Subject;
use super::model::{Content, Item};
use super::tests_world::*;
use crate::library;
use crate::tutor::notebook::{self, update};
use crate::tutor::{Error, NotebookPatch, Result, TutorError};
use std::{cell::RefCell, collections::HashSet, fs};
use tempfile::TempDir;
use uuid::Uuid;

fn target(w: &World) -> Target {
    Target::new(w.vault.clone(), w.notebook, Subject::Informatics)
}

/// A copy of `item` with a new id and `stem`.
fn copy(item: &Item, stem: &str) -> Item {
    let mut copy = item.clone();
    copy.id = Uuid::new_v4();
    if let Content::Single { stem: s, .. } = &mut copy.content {
        *s = stem.into();
    }
    copy
}

fn stem(item: &Item) -> String {
    match &item.content {
        Content::Single { stem, .. } => stem.clone(),
        _ => unreachable!(),
    }
}

/// Saves without an embedding model: only the same words repeat.
fn by_words(w: &World, items: &[Item]) -> Result<HashSet<Uuid>> {
    bank::save_with(&w.lib, &mut target(w), items, |_| Ok(None))
}

/// A world whose bank holds one verified single-choice item.
async fn banked(request_id: &str) -> (World, Item) {
    let w = world(honest()).await;
    w.generate(1, request_id, |_| {}).await.0.unwrap();
    let first = w.bank().remove(0).item;
    (w, first)
}

#[tokio::test]
async fn repeats_are_not_banked_and_changed_or_removed_sources_make_items_stale() {
    let (w, first) = banked("job-bank").await;
    let original = stem(&first);
    let save = |items: &[Item], similarity: f32| {
        bank::save_with(&w.lib, &mut target(&w), items, |texts| {
            // The first banked item is `similarity` close to every other text.
            let other = vec![similarity, (1.0 - similarity * similarity).sqrt()];
            let vectors = texts.iter().map(|t| {
                if t.starts_with(&original) {
                    vec![1.0, 0.0]
                } else {
                    other.clone()
                }
            });
            Ok(Some(vectors.collect()))
        })
        .unwrap()
    };
    // The same words in other case and punctuation.
    let same = copy(&first, &original.to_uppercase().replace('?', " !"));
    assert!(save(std::slice::from_ref(&same), 0.0).contains(&same.id));
    // A paraphrase with the same numbers, close enough.
    let close = copy(&first, "Какое количество знаков 0?");
    assert!(save(std::slice::from_ref(&close), bank::SIMILAR + 0.01).contains(&close.id));
    // Close, but about other numbers.
    let numbered = copy(&first, "Какое количество знаков 16?");
    assert!(save(&[numbered], bank::SIMILAR + 0.01).is_empty());
    // Not close enough.
    let far = copy(&first, "Что такое разряд 0?");
    assert!(save(&[far], bank::SIMILAR - 0.01).is_empty());
    assert_eq!(w.bank().len(), 3);

    let path = w.vault.join(w.lib.note_path(w.docs[0]).unwrap().unwrap());
    let note = fs::read_to_string(&path).unwrap();
    fs::write(&path, note.replace("две", "2")).unwrap();
    assert!(w.bank().iter().all(|b| b.stale));
    // A stale item does not keep its question from being written again.
    assert!(save(&[copy(&first, &original)], 0.0).is_empty());
    fs::write(&path, note).unwrap();
    assert!(w.bank().iter().all(|b| !b.stale));

    let removed = NotebookPatch {
        sources: Some(vec![]),
        ..Default::default()
    };
    update(&w.vault, w.notebook, removed).unwrap();
    assert!(w.bank().iter().all(|b| b.stale));
}

#[tokio::test]
async fn formulas_that_differ_in_a_sign_are_different_questions() {
    let (w, first) = banked("job-signs").await;
    let alike = |texts: &[&str]| Ok(Some(vec![vec![1.0]; texts.len()]));
    for text in [
        "Решите $2x+6=0$",
        "Решите $2x-6=0$",
        "Решите $2x-6<0$",
        r"Найдите $\sin a$ при a",
        r"Найдите $\cos a$ при a",
        "Решите $x-y$",
        "Решите $x+y$",
    ] {
        let item = copy(&first, text);
        let skipped = bank::save_with(&w.lib, &mut target(&w), &[item], alike).unwrap();
        assert!(skipped.is_empty(), "{text}");
    }
    // A display formula counts too.
    for text in ["Решите $$a-b-c$$", "Решите $$a+b+c$$"] {
        let skipped = bank::save_with(&w.lib, &mut target(&w), &[copy(&first, text)], alike);
        assert!(skipped.unwrap().is_empty(), "{text}");
    }
    // Outside formulas and away from digits these signs are punctuation.
    for (kept, again) in [
        ("Абай - поэт", "Абай — поэт"),
        ("Что такое e-mail", "Что такое e mail"),
        ("Это *важный* вопрос", "Это важный вопрос"),
        (r"Цена в \$ - какая", r"Цена в \$ — какая"),
    ] {
        assert!(by_words(&w, &[copy(&first, kept)]).unwrap().is_empty());
        let again = copy(&first, again);
        let skipped = by_words(&w, std::slice::from_ref(&again)).unwrap();
        assert!(skipped.contains(&again.id), "{kept}");
    }
}

#[tokio::test]
async fn a_verified_item_replaces_the_unverified_one_it_repeats() {
    let (w, first) = banked("job-replace").await;
    let mut unverified = copy(&first, "Сколько всего знаков?");
    unverified.verified = false;
    assert!(by_words(&w, std::slice::from_ref(&unverified))
        .unwrap()
        .is_empty());
    let verified = copy(&first, "СКОЛЬКО всего знаков");
    assert!(by_words(&w, std::slice::from_ref(&verified))
        .unwrap()
        .is_empty());
    let ids: HashSet<_> = w.bank().iter().map(|b| b.item.id).collect();
    assert_eq!(ids, HashSet::from([first.id, verified.id]));
    // Neither kind replaces a verified one.
    for verified in [true, false] {
        let mut again = copy(&first, "Сколько всего знаков");
        again.verified = verified;
        assert!(by_words(&w, std::slice::from_ref(&again))
            .unwrap()
            .contains(&again.id));
    }
    assert_eq!(w.bank().len(), 2);
}

#[tokio::test]
async fn replacing_an_item_whose_file_is_already_gone_is_fine() {
    let (w, first) = banked("job-gone").await;
    let mut unverified = copy(&first, "Сколько всего знаков?");
    unverified.verified = false;
    by_words(&w, std::slice::from_ref(&unverified)).unwrap();
    let dir = notebook::find(&w.vault, w.notebook).unwrap().dir;
    let file = dir.join(format!("ent/bank/{}.md", unverified.id));
    // Removed by the student while the questions were being embedded.
    let verified = copy(&first, "СКОЛЬКО всего знаков");
    let skipped = bank::save_with(&w.lib, &mut target(&w), &[verified], |_| {
        fs::remove_file(&file).unwrap();
        Ok(None)
    });
    assert!(skipped.unwrap().is_empty());
    assert_eq!(w.bank().len(), 2);
}

#[tokio::test]
async fn a_job_embeds_each_question_once() {
    let (w, first) = banked("job-cache").await;
    let mut target = target(&w);
    let embedded = RefCell::new(Vec::new());
    for (number, expected) in [(1, 2), (2, 1), (3, 1)] {
        let item = copy(&first, &format!("Вопрос номер {number}"));
        bank::save_with(&w.lib, &mut target, &[item], |texts| {
            embedded.borrow_mut().push(texts.len());
            Ok(Some(vec![vec![1.0]; texts.len()]))
        })
        .unwrap();
        assert_eq!(embedded.borrow().last(), Some(&expected));
    }
}

#[tokio::test]
async fn an_embedding_failure_saves_nothing() {
    let (w, first) = banked("job-embed-fails").await;
    let item = copy(&first, "Другой вопрос 9");
    let failed = bank::save_with(&w.lib, &mut target(&w), &[item], |_| {
        Err(library::Error::VaultChanged.into())
    });
    assert_eq!(failed, Err(Error::Library(library::Error::VaultChanged)));
    assert_eq!(w.bank().len(), 1);
}

/// Runs seven items, making `change` after the first batch of five was saved.
async fn changed_during(request_id: &str, change: impl Fn(&World)) -> (World, Result<usize>) {
    let w = world(honest()).await;
    let (report, _) = w.generate(7, request_id, |_| change(&w)).await;
    (w, report.map(|r| r.accepted))
}

#[tokio::test]
async fn a_renamed_notebook_still_gets_its_items() {
    let (w, accepted) = changed_during("job-renamed", |w| {
        let rename = NotebookPatch {
            title: Some("Renamed".into()),
            ..Default::default()
        };
        update(&w.vault, w.notebook, rename).unwrap();
    })
    .await;
    assert_eq!(accepted, Ok(7));
    assert_eq!(w.bank().len(), 7);
}

#[tokio::test]
async fn a_deleted_notebook_ends_the_job() {
    let (_, accepted) = changed_during("job-deleted", |w| {
        notebook::delete(&w.vault, w.notebook, true).unwrap();
    })
    .await;
    assert_eq!(accepted, Err(TutorError::NotFound.into()));
}

#[tokio::test]
async fn a_notebook_that_changed_subject_gets_no_more_items() {
    let (w, accepted) = changed_during("job-subject", |w| {
        let patch = NotebookPatch {
            ent_subject: Some(Some(Subject::Physics)),
            ..Default::default()
        };
        update(&w.vault, w.notebook, patch).unwrap();
    })
    .await;
    assert_eq!(accepted, Err(TutorError::InvalidInput.into()));
    assert_eq!(w.bank().len(), 5);
}

#[tokio::test]
async fn another_vault_ends_the_job() {
    let other = TempDir::new().unwrap();
    let chosen = serde_json::to_vec(&other.path().canonicalize().unwrap()).unwrap();
    let (w, accepted) = changed_during("job-vault", |w| {
        let config = w.temp.path().join("cfg");
        fs::create_dir_all(&config).unwrap();
        fs::write(config.join("vault.json"), &chosen).unwrap();
    })
    .await;
    assert_eq!(accepted, Err(Error::Library(library::Error::VaultChanged)));
    assert_eq!(fs::read_dir(other.path()).unwrap().count(), 0);
    assert_ne!(w.lib.vault_root().unwrap(), w.vault);
}
