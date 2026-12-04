//! A book's page markers from the note to search, passages and the index.
use super::tests::{indexed_vault, setup, write};
use super::*;
use rusqlite::Connection;

/// The note of an import of `kind` with `body` under its frontmatter.
fn note(kind: &str, body: &str) -> String {
    format!(
        "---\nid: {}\ntitle: Физика 10\nsource_sha256: abc\nimported_at: 0\nkind: {kind}\n---\n{body}",
        uuid::Uuid::from_u128(7)
    )
}

const OVER_A_BREAK: &str = "<!-- page 44 -->\nСвет это электромагнитная волна. Скорость света в вакууме\n<!-- page 45 -->\nравна тремстам тысячам километров в секунду.\n";

fn find(lib: &Library, query: &str) -> Vec<search::Hit> {
    let db = lib.connection(&lib.vault().unwrap()).unwrap();
    search::find(&db, query, 20).unwrap()
}

/// The text between the UTF-16 offsets of `text`.
fn slice(text: &str, from: i64, to: i64) -> String {
    let units: Vec<u16> = text.encode_utf16().collect();
    String::from_utf16(&units[from as usize..to as usize]).unwrap()
}

#[test]
fn a_sentence_over_a_page_break_is_searched_and_cited_as_one() {
    let saved = note("pdf", OVER_A_BREAK);
    let (_temp, lib, _) = indexed_vault(&[("book.md", &saved)]);
    let hits = find(&lib, "вакууме равна");
    assert_eq!(hits.len(), 1);
    let hit = &hits[0];
    assert_eq!((hit.page, hit.page_end), (Some(44), Some(45)));
    assert!(
        hit.snippet.contains("⟦вакууме⟧\n⟦равна⟧"),
        "{}",
        hit.snippet
    );
    assert!(!hit.snippet.contains("page"), "{}", hit.snippet);
    assert!(find(&lib, "page").is_empty());
    assert!(find(&lib, "45").is_empty());

    // The offsets point into the saved note, marker and all, and lead back to the clean text.
    let cited = slice(&saved, hit.start_utf16, hit.end_utf16);
    assert!(
        cited.contains("вакууме\n<!-- page 45 -->\nравна"),
        "{cited}"
    );
    assert_eq!(&saved[hit.start as usize..hit.end as usize], cited);
    let book = BookText::from_note(&saved);
    let units = book
        .clean_units(hit.start_utf16 as u32..hit.end_utf16 as u32)
        .unwrap();
    let clean = slice(book.text(), units.start as i64, units.end as i64);
    assert_eq!(clean, cited.replace("<!-- page 45 -->\n", ""));

    let passages = hybrid::retrieve(&lib, "скорость света", None, 5).unwrap();
    assert!(
        passages[0].text.contains("в вакууме\nравна тремстам"),
        "{}",
        passages[0].text
    );
    assert!(!passages[0].text.contains("<!--"));
    assert_eq!(
        (passages[0].hit.hit.page, passages[0].hit.hit.page_end),
        (Some(44), Some(45))
    );
    let json = serde_json::to_value(&passages[0].hit).unwrap();
    assert_eq!((&json["page"], &json["page_end"]), (&44.into(), &45.into()));
}

#[test]
fn every_passage_of_a_long_book_carries_the_pages_it_lies_on() {
    let body: String = (1..=30)
        .map(|page| {
            let words = format!("слово{page} 🎓 текст. ").repeat(30 + page % 7);
            format!("<!-- page {page} -->\n{words}\n")
        })
        .collect();
    let saved = note("epub", &format!("Предисловие без номера.\n{body}"));
    let (_temp, lib, _) = indexed_vault(&[("book.md", &saved)]);
    let db = lib.connection(&lib.vault().unwrap()).unwrap();
    let mut statement = db
        .prepare(
            "SELECT start,end,start_utf16,end_utf16,text,page,page_end FROM chunks ORDER BY start",
        )
        .unwrap();
    type Row = (usize, usize, i64, i64, String, Option<u32>, Option<u32>);
    let rows: Vec<Row> = statement
        .query_map([], |r| {
            let at = |i| r.get::<_, i64>(i).map(|n| n as usize);
            Ok((
                at(0)?,
                at(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
            ))
        })
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert!(rows.len() > 5);
    // The page of the last marker before a byte of the saved note.
    let page_at = |byte: usize| {
        let (_, after) = saved[..byte].rsplit_once("<!-- page ")?;
        after.split(' ').next()?.parse::<u32>().ok()
    };
    for (start, end, start_utf16, end_utf16, text, page, page_end) in rows {
        let raw = &saved[start..end];
        assert_eq!(slice(&saved, start_utf16, end_utf16), raw);
        let clean: Vec<&str> = raw.lines().filter(|l| !l.starts_with("<!--")).collect();
        assert_eq!(text.lines().collect::<Vec<_>>(), clean);
        assert_eq!((page, page_end), (page_at(start), page_at(end)), "{raw}");
    }
}

#[test]
fn markers_changed_by_hand_never_give_a_wrong_page_or_reach_search() {
    let pages = |body: &str| {
        let (_temp, lib, _) = indexed_vault(&[("book.md", &note("pdf", body))]);
        assert!(find(&lib, "page").is_empty(), "{body}");
        let hit = find(&lib, "якорь").remove(0);
        (hit.page, hit.page_end)
    };
    // A deleted marker leaves its text on the page before; a label that is no number is unknown.
    assert_eq!(pages("<!-- page 4 -->\nодин\nякорь\n"), (Some(4), Some(4)));
    assert_eq!(
        pages("<!-- page 4 -->\nодин\n<!-- page iv -->\nякорь\n"),
        (Some(4), None)
    );
    assert_eq!(
        pages("  <!-- page 5 -->  \r\nякорь\r\n<!-- page 6 -->"),
        (Some(5), Some(5))
    );
    assert_eq!(pages("якорь\n<!-- page 2 -->\nдва\n"), (None, Some(2)));
    // Numbers that run backwards are all in doubt.
    assert_eq!(
        pages("<!-- page 9 -->\nякорь\n<!-- page 3 -->\nтри\n"),
        (None, None)
    );
}

#[test]
fn only_imported_books_are_read_for_markers() {
    let comment = "Пример комментария:\n<!-- page 12 -->\nякорь\n";
    for saved in [
        comment.to_owned(),
        format!("---\ntitle: Мои заметки\nkind: pdf\n---\n{comment}"),
        note("web", comment),
        note("docx", comment),
    ] {
        let (_temp, lib, _) = indexed_vault(&[("note.md", &saved)]);
        let hit = find(&lib, "page").remove(0);
        assert_eq!((hit.page, hit.page_end), (None, None), "{saved}");
        assert_eq!(BookText::from_note(&saved).text(), saved);
    }
    // A book imported before pages were marked has none.
    let old = note("pdf", "Старый учебник. якорь\n");
    let (_temp, lib, _) = indexed_vault(&[("book.md", &old)]);
    let hit = find(&lib, "якорь").remove(0);
    assert_eq!((hit.page, hit.page_end), (None, None));
    let json = serde_json::to_value(&hit).unwrap();
    assert!(json.get("page").is_none() && json.get("page_end").is_none());
}

#[test]
fn a_cache_without_page_columns_rebuilds_and_carries_unchanged_vectors() {
    let marked = note("pdf", OVER_A_BREAK);
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    write(&vault, "book.md", marked.as_bytes());
    write(&vault, "plain.md", "Обычная заметка".as_bytes());
    lib.rebuild(&vault).unwrap();
    let mut old = lib.connection(&vault).unwrap();
    // As schema 3 stored it: the marker was part of the passage.
    old.execute(
        "UPDATE chunks SET text=? WHERE page IS NOT NULL",
        [OVER_A_BREAK.trim()],
    )
    .unwrap();
    let chunks = vectors::missing(&old, 10).unwrap();
    assert_eq!(chunks.len(), 2);
    vectors::store(&mut old, &chunks, &[vec![1.0, 0.0], vec![0.0, 1.0]]).unwrap();
    old.execute_batch(
        "ALTER TABLE chunks DROP COLUMN page;
        ALTER TABLE chunks DROP COLUMN page_end;
        PRAGMA user_version=3;",
    )
    .unwrap();
    drop(old);

    let db: Connection = lib.connection(&vault).unwrap();
    // The plain note's vector stays; the book's passage changed and is embedded again.
    assert_eq!(vectors::counts(&db).unwrap(), (2, 1));
    assert_eq!(find(&lib, "вакууме")[0].page, Some(44));
}

#[test]
fn an_empty_passage_stays_in_order_and_an_end_inside_a_marker_has_no_place() {
    let saved = note("pdf", OVER_A_BREAK);
    let book = BookText::from_note(&saved);
    let second = book.text().find("равна").unwrap();
    for at in [0, second, book.text().len()] {
        let raw = book.raw_bytes(at..at);
        assert!(raw.start <= raw.end, "{raw:?}");
    }

    let marker = saved.find("<!-- page 45").unwrap();
    let inside = saved[..marker].encode_utf16().count() as u32 + 4;
    assert_eq!(book.clean_units(0..inside), None);
    assert_eq!(book.clean_units(inside..inside + 40), None);
    assert!(book.clean_units(0..inside - 4).is_some());
}

#[test]
fn a_note_with_a_byte_order_mark_and_markers_is_cited_exactly() {
    let read = note("pdf", OVER_A_BREAK);
    let saved = format!("\u{feff}{read}");
    let (_temp, lib, _) = indexed_vault(&[("book.md", &saved)]);
    let hit = find(&lib, "вакууме равна").remove(0);
    assert_eq!((hit.page, hit.page_end), (Some(44), Some(45)));
    // Bytes point into the file; UTF-16 offsets into the note as it is read, without the mark.
    let cited = slice(&read, hit.start_utf16, hit.end_utf16);
    assert!(
        cited.contains("вакууме\n<!-- page 45 -->\nравна"),
        "{cited}"
    );
    assert_eq!(&saved[hit.start as usize..hit.end as usize], cited);
}
