//! Citations as generation saves them, from the real index and retrieval, turned into anchors.
use super::{
    attempt::{Attempt, Mode},
    bank::source_hash,
    blueprint::Subject,
    model::Citation,
    results::results,
    review::{review, ReviewState},
    session::Session,
    tests::{item, single},
};
use crate::{
    concepts::{store, Anchor},
    library::{hybrid, tests::indexed_vault, BookText, Library},
    tutor::prompt,
};
use std::fs;
use uuid::Uuid;

/// One paragraph, well over the 300 characters a citation keeps of it.
const LINES: [&str; 6] = [
    "Фотосинтез превращает энергию света в химическую энергию растений.",
    "Хлорофилл поглощает красные и синие лучи, а зелёные отражает.",
    "В световой фазе вода расщепляется и выделяется кислород.",
    "В темновой фазе углекислый газ связывается в органические вещества.",
    "Интенсивность процесса зависит от освещённости и температуры листа.",
    "Продукты фотосинтеза растение расходует на рост и дыхание клеток.",
];

/// A Markdown note with that paragraph.
fn markdown(title: &str, eol: &str) -> String {
    let paragraph = LINES.join(eol);
    format!("---{eol}title: {title}{eol}---{eol}# Конспект{eol}{eol}{paragraph}{eol}")
}

/// An imported book whose page break falls within the part a citation keeps.
fn pdf(title: &str) -> String {
    format!(
        "---\nid: 7c9e6679-7425-40de-944b-e07fc1f90ae7\ntitle: {title}\nkind: pdf\nimported_at: 0\nsource_sha256: x\n---\n<!-- page 1 -->\n{}\n<!-- page 2 -->\n{}\n",
        LINES[..2].join("\n"),
        LINES[2..].join("\n"),
    )
}

/// A one-task attempt whose citation is what generation saves: retrieved from the index,
/// numbered by the tutor and stamped with the source's hash.
fn cited(lib: &Library, document: Uuid) -> Attempt {
    let found = hybrid::retrieve(lib, "фотосинтез хлорофилл", Some(&[document]), 1).unwrap();
    let passage = prompt::cite(found).remove(0).source;
    let mut task = item(single(4, 0));
    task.cites = vec![Citation {
        source_sha256: source_hash(&lib.note_text(document).unwrap()),
        passage,
    }];
    Session::new(
        Subject::Mathematics,
        Mode::TopicPractice,
        vec![task],
        None,
        100,
    )
    .attempt()
    .unwrap()
}

/// The anchor of the card made from the attempt, or `None` without a usable source. The card
/// is removed again.
fn anchor(lib: &Library, a: &Attempt) -> Option<Anchor> {
    let id = a.items[0].item.id;
    let state = review(lib, a, &results(a).unwrap(), Some(&[id])).unwrap()[&id];
    if state == ReviewState::NoSource {
        return None;
    }
    let vault = lib.vault_root().unwrap();
    let mut card = store::load_all(&vault).unwrap().remove(0);
    store::delete(&vault, id).unwrap();
    assert_eq!(card.sources.len(), 1);
    card.sources.pop()
}

/// What the anchor covers in `note`, page markers left out.
fn covered(note: &str, a: &Anchor) -> String {
    let book = BookText::from_note(note);
    let units: Vec<u16> = book.text().encode_utf16().collect();
    String::from_utf16(&units[book.clean_units(a.start..a.end).unwrap()]).unwrap()
}

#[test]
fn an_unchanged_source_keeps_the_whole_cited_passage() {
    for note in [
        markdown("Лист", "\n"),
        markdown("Лист", "\r\n"),
        pdf("Книга"),
    ] {
        let (_temp, lib, docs) = indexed_vault(&[("n.md", &note)]);
        let a = cited(&lib, docs[0].1);
        let saved = &a.items[0].item.cites[0].passage;
        assert!(saved.quote.ends_with('…'));
        let found = anchor(&lib, &a).expect(&note);
        assert_eq!(
            (found.start, found.end),
            (saved.start_utf16, saved.end_utf16)
        );
        assert_eq!(found.quote, saved.quote);
    }
}

#[test]
fn a_cut_passage_is_found_again_where_it_now_stands() {
    let (lf, crlf) = (markdown("Лист", "\n"), markdown("Лист", "\r\n"));
    let longer = "Лист растения и всё, что в нём происходит";
    for (before, after) in [
        (lf.clone(), markdown(longer, "\n")),
        (pdf("Книга"), pdf(longer)),
        (
            lf.clone(),
            lf.replace("# Конспект", "# Введение\n\nКоротко.\n\n# Конспект"),
        ),
        (
            pdf("Книга"),
            pdf("Книга").replace("<!-- page 1 -->", "<!-- page 1 -->\nВступление."),
        ),
        (crlf.clone(), lf.clone()),
        (lf.clone(), crlf.clone()),
        // Only a part of the note was saved with other line endings.
        (crlf.clone(), format!("{lf}Ещё строка.\r\n")),
    ] {
        let (_temp, lib, docs) = indexed_vault(&[("n.md", &before)]);
        let a = cited(&lib, docs[0].1);
        let saved = &a.items[0].item.cites[0].passage.quote;
        fs::write(lib.vault_root().unwrap().join("n.md"), &after).unwrap();
        let found = anchor(&lib, &a).expect(&after);
        let kept = saved.strip_suffix('…').unwrap();
        assert_eq!(
            covered(&after, &found).replace("\r\n", "\n"),
            kept.replace("\r\n", "\n"),
            "{after}"
        );
        assert_eq!(&found.quote, saved, "the reveal step shows it as saved");
    }
}

#[test]
fn a_cut_passage_that_now_stands_twice_gives_no_card() {
    let note = markdown("Лист", "\n");
    let (_temp, lib, docs) = indexed_vault(&[("n.md", &note)]);
    let a = cited(&lib, docs[0].1);
    let twice = format!("{note}\n# Конспект\n\n{}\n", LINES.join("\n"));
    fs::write(lib.vault_root().unwrap().join("n.md"), twice).unwrap();
    assert_eq!(anchor(&lib, &a), None);
}

#[test]
fn a_title_that_repeats_the_passage_neither_blocks_nor_takes_the_anchor() {
    for line in [LINES.join(" "), LINES[1].to_owned()] {
        let note = |extra: &str, body: &str| format!("---\ntitle: {line}\n{extra}---\n{body}\n");
        let (_temp, lib, docs) = indexed_vault(&[("n.md", &note("", &line))]);
        let path = lib.vault_root().unwrap().join("n.md");
        let a = cited(&lib, docs[0].1);
        let kept = a.items[0].item.cites[0].passage.quote.trim_end_matches('…');
        // A longer frontmatter moves the passage; an edited body changes the hash as well.
        for changed in [
            note("tags: [лист]\n", &line),
            note("", &format!("Вступление.\n\n{line}")),
        ] {
            fs::write(&path, &changed).unwrap();
            let found = anchor(&lib, &a).expect(&changed);
            assert_eq!(covered(&changed, &found), kept);
            let body = changed.rfind(kept).unwrap();
            assert_eq!(found.start as usize, changed[..body].encode_utf16().count());
        }
        fs::write(&path, note("", "Другой текст.")).unwrap();
        assert_eq!(anchor(&lib, &a), None, "the title alone is no source");
    }
}
