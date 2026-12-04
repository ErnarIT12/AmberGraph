//! Tests for the concept store.
use super::store::{delete, load_all, marks, save, save_tasks_with, TaskCard};
use super::*;
use std::{fs, path::Path};
use tempfile::TempDir;
use uuid::Uuid;

const NOTE_PATH: &str = "Sources/note.md";

fn item(title: &str, quote: &str, start: u32, end: u32) -> AcceptedConcept {
    AcceptedConcept {
        title: title.into(),
        definition: format!("About {title}."),
        quote: quote.into(),
        start,
        end,
        requires: vec![],
        existing: None,
    }
}

fn save_one(vault: &Path, note: Uuid, item: AcceptedConcept) -> Concept {
    save(vault, note, NOTE_PATH, &[item]).unwrap().remove(0)
}

fn concept_file(vault: &Path, name: &str) -> String {
    fs::read_to_string(vault.join("Concepts").join(name)).unwrap()
}

fn write_concept(vault: &Path, name: &str, text: &str) {
    fs::create_dir_all(vault.join("Concepts")).unwrap();
    fs::write(vault.join("Concepts").join(name), text).unwrap();
}

fn id_text(n: u128) -> String {
    Uuid::from_u128(n).to_string()
}

fn count_files(vault: &Path) -> usize {
    fs::read_dir(vault.join("Concepts")).unwrap().count()
}

#[test]
fn round_trip() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    assert!(load_all(tmp.path()).unwrap().is_empty());
    let mut accepted = item("Фотосинтез", "Фотосинтез — это процесс.", 10, 35);
    accepted.definition = "  Процесс на свету.  ".into();
    let saved = save(tmp.path(), note, NOTE_PATH, &[accepted]).unwrap();
    assert_eq!(saved.len(), 1);
    let c = &saved[0];
    assert_eq!(c.title, "Фотосинтез");
    assert_eq!(c.definition, "Процесс на свету.");
    assert_eq!(c.path, "Concepts/Фотосинтез.md");
    assert!(c.aliases.is_empty() && c.requires.is_empty());
    assert_eq!(
        c.sources,
        [Anchor {
            note,
            path: NOTE_PATH.into(),
            quote: "Фотосинтез — это процесс.".into(),
            start: 10,
            end: 35
        }]
    );
    assert_eq!(load_all(tmp.path()).unwrap(), saved);
    let text = concept_file(tmp.path(), "Фотосинтез.md");
    assert!(text.starts_with(&format!("---\nid: {}\ntitle: Фотосинтез\nsources:\n", c.id)));
    assert!(!text.contains("aliases") && !text.contains("requires"));
    assert!(text.ends_with("---\nПроцесс на свету.\n"));
}

#[test]
fn obsidian_edited_file_keeps_unknown_keys_after_merge() {
    let tmp = TempDir::new().unwrap();
    let (a, b) = (Uuid::new_v4(), Uuid::new_v4());
    let id = id_text(1);
    let text = format!(
        "\u{feff}---\r\nid: {id}\r\ntitle: Osmosis\r\ntags:\r\n  - biology\r\n  - cell\r\naliases:\r\n  - Diffusion of water\r\nrequires: [\"[[Membrane]]\"]\r\nsources:\r\n  - note: {a}\r\n    path: Sources/a.md\r\n    quote: water moves\r\n    start: 5\r\n    end: 16\r\n---\r\nWater crosses a membrane.\r\nSecond line.\r\n"
    );
    write_concept(tmp.path(), "Osmosis.md", &text);
    let loaded = load_all(tmp.path()).unwrap();
    assert_eq!(loaded.len(), 1);
    assert_eq!(loaded[0].aliases, ["Diffusion of water"]);
    assert_eq!(
        loaded[0].definition,
        "Water crosses a membrane.\nSecond line."
    );
    assert_eq!(loaded[0].sources.len(), 1);

    let merged = save_one(tmp.path(), b, item("osmosis", "new passage", 40, 51));
    assert_eq!(merged.id, Uuid::from_u128(1));
    assert_eq!(merged.sources.len(), 2);
    let rewritten = concept_file(tmp.path(), "Osmosis.md");
    assert!(
        rewritten.contains("tags:\n- biology\n- cell\n"),
        "{rewritten}"
    );
    assert!(rewritten.contains("Diffusion of water"));
    assert!(rewritten.contains("[[Membrane]]"));
    assert!(!rewritten.contains('\r') && !rewritten.contains('\u{feff}'));
    assert_eq!(count_files(tmp.path()), 1);
}

#[test]
fn requires_links_with_alias_heading_and_nesting() {
    let tmp = TempDir::new().unwrap();
    for (n, title, aliases) in [
        (2, "Cell", "[Клетка]"),
        (3, "Ёлка", "[]"),
        (4, "Gene", "[]"),
    ] {
        write_concept(
            tmp.path(),
            &format!("{title}.md"),
            &format!(
                "---\nid: {}\ntitle: {title}\naliases: {aliases}\n---\nx\n",
                id_text(n)
            ),
        );
    }
    write_concept(
        tmp.path(),
        "Main.md",
        &format!(
            "---\nid: {}\ntitle: Main\nrequires:\n  - \"[[cell|the cell]]\"\n  - \"[[Gene#History]]\"\n  - [[Елка]]\n  - \"[[Main]]\"\n  - \"[[Nowhere]]\"\n  - \"[[Cell]]\"\n  - Клетка\n---\n",
            id_text(1)
        ),
    );
    let main = load_all(tmp.path())
        .unwrap()
        .into_iter()
        .find(|c| c.title == "Main")
        .unwrap();
    assert_eq!(
        main.requires,
        [Uuid::from_u128(2), Uuid::from_u128(4), Uuid::from_u128(3)]
    );
}

#[test]
fn file_names_are_sanitised_and_collisions_numbered() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let mut paths = vec![];
    for title in ["A/B: C?", "???", ":::", "***"] {
        paths.push(save_one(tmp.path(), note, item(title, "q", 0, 5)).path);
    }
    assert_eq!(
        paths,
        [
            "Concepts/A B C.md",
            "Concepts/Concept.md",
            "Concepts/Concept 2.md",
            "Concepts/Concept 3.md"
        ]
    );
}

#[test]
fn long_titles_and_foreign_files() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let long = "Ж".repeat(150);
    let c = save_one(tmp.path(), note, item(&long, "q", 500, 510));
    assert_eq!(c.title, long);
    assert_eq!(c.path, format!("Concepts/{}.md", "Ж".repeat(100)));
    // Titles that differ only after the cut get numbered names.
    let c = save_one(tmp.path(), note, item(&format!("{long}Щ"), "q", 520, 530));
    assert_eq!(c.path, format!("Concepts/{} 2.md", "Ж".repeat(100)));
    // A file that is not a concept still blocks the name, ignoring case.
    write_concept(tmp.path(), "Taken.MD", "plain");
    let c = save_one(tmp.path(), note, item("taken", "q", 600, 610));
    assert_eq!(c.path, "Concepts/taken 2.md");
}

#[test]
fn merges_by_id_and_by_title_key() {
    let tmp = TempDir::new().unwrap();
    let (a, b) = (Uuid::new_v4(), Uuid::new_v4());
    let first = save_one(tmp.path(), a, item("Ёлка Новогодняя", "one", 0, 3));
    let mut renamed = item("Totally different", "two", 10, 13);
    renamed.existing = Some(first.id);
    renamed.definition = "Ignored definition".into();
    let by_id = save_one(tmp.path(), b, renamed);
    assert_eq!(by_id.id, first.id);
    assert_eq!(by_id.title, "Ёлка Новогодняя");
    assert_eq!(by_id.definition, "About Ёлка Новогодняя.");
    assert_eq!(by_id.sources.len(), 2);

    let by_key = save_one(tmp.path(), b, item("ЕЛКА  новогодняя!", "three", 20, 25));
    assert_eq!(by_key.id, first.id);
    assert_eq!(by_key.sources.len(), 3);

    // A vanished `existing` falls back to the title key, then to a new concept.
    let mut stale = item("елка новогодняя", "four", 30, 34);
    stale.existing = Some(Uuid::new_v4());
    assert_eq!(save_one(tmp.path(), b, stale).id, first.id);
    let mut fresh = item("Other", "five", 40, 44);
    fresh.existing = Some(Uuid::new_v4());
    assert_ne!(save_one(tmp.path(), b, fresh).id, first.id);
    assert_eq!(count_files(tmp.path()), 2);
}

#[test]
fn alias_title_matches_and_empty_definition_is_filled() {
    let tmp = TempDir::new().unwrap();
    write_concept(
        tmp.path(),
        "Photosynthesis.md",
        &format!(
            "---\nid: {}\ntitle: Photosynthesis\naliases:\n  - Фотосинтез\n---\n",
            id_text(7)
        ),
    );
    let c = save_one(tmp.path(), Uuid::new_v4(), item("фотосинтез", "q", 1, 2));
    assert_eq!(c.id, Uuid::from_u128(7));
    assert_eq!(c.definition, "About фотосинтез.");
    assert_eq!(c.aliases, ["Фотосинтез"]);
}

#[test]
fn overlapping_anchor_in_same_note_is_not_duplicated() {
    let tmp = TempDir::new().unwrap();
    let (a, b) = (Uuid::new_v4(), Uuid::new_v4());
    save_one(tmp.path(), a, item("Term", "quote", 10, 20));
    let same = save_one(tmp.path(), a, item("Term", "quote", 15, 25));
    assert_eq!(same.sources.len(), 1);
    let adjacent = save_one(tmp.path(), a, item("Term", "quote", 20, 30));
    assert_eq!(adjacent.sources.len(), 2);
    let other_note = save_one(tmp.path(), b, item("Term", "quote", 10, 20));
    assert_eq!(other_note.sources.len(), 3);
}

#[test]
fn batch_duplicates_merge_and_requires_resolve() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    write_concept(
        tmp.path(),
        "Vault Concept.md",
        &format!("---\nid: {}\ntitle: Vault Concept\n---\nv\n", id_text(9)),
    );
    let mut a = item("Alpha", "q1", 0, 5);
    a.requires = vec![
        "beta".into(),
        "vault concept".into(),
        "Unknown".into(),
        "ALPHA".into(),
    ];
    let mut a2 = item("alpha", "q2", 10, 15);
    a2.requires = vec!["Beta".into()];
    let b = item("Beta", "q3", 20, 25);
    let saved = save(tmp.path(), note, NOTE_PATH, &[a, b, a2]).unwrap();
    assert_eq!(saved.len(), 2);
    let (alpha, beta) = (&saved[0], &saved[1]);
    assert_eq!(alpha.title, "Alpha");
    assert_eq!(alpha.sources.len(), 2);
    assert_eq!(alpha.requires, [beta.id, Uuid::from_u128(9)]);
    assert!(beta.requires.is_empty());
    assert!(concept_file(tmp.path(), "Alpha.md").contains("[[Beta]]"));
    assert_eq!(count_files(tmp.path()), 3);

    // A second batch unites `requires` with what the file already has.
    let beta_id = beta.id;
    let mut again = item("Alpha", "q4", 40, 45);
    again.requires = vec!["Beta".into(), "Vault Concept".into(), "Gamma".into()];
    let gamma = item("Gamma", "q5", 50, 55);
    let saved = save(tmp.path(), note, NOTE_PATH, &[again, gamma]).unwrap();
    assert_eq!(
        saved[0].requires,
        [beta_id, Uuid::from_u128(9), saved[1].id]
    );
    assert_eq!(saved[0].sources.len(), 3);
}

#[test]
fn invalid_input_is_rejected_without_writing() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let good = item("Good", "q", 0, 1);
    let mut long = item("T", "q", 0, 1);
    long.definition = "d".repeat(4001);
    let bad = [
        item("   ", "q", 0, 1),
        item(&"t".repeat(201), "q", 0, 1),
        item("T", "   ", 0, 1),
        item("T", "", 0, 1),
        item("T", "q", 5, 5),
        item("T", "q", 6, 5),
        long,
    ];
    for b in bad {
        assert_eq!(
            save(tmp.path(), note, NOTE_PATH, &[good.clone(), b]),
            Err(Error::Concept(ConceptError::InvalidInput))
        );
    }
    assert!(!tmp.path().join("Concepts").exists());
    let mut limit = item(&"t".repeat(200), "q", 0, 1);
    limit.definition = "d".repeat(4000);
    assert!(save(tmp.path(), note, NOTE_PATH, &[limit]).is_ok());
}

#[test]
fn invalid_and_duplicate_files_are_ignored() {
    let tmp = TempDir::new().unwrap();
    let id = id_text(1);
    let front = |id: &str, rest: &str| format!("---\nid: {id}\n{rest}---\n");
    write_concept(tmp.path(), "A.md", &front(&id, "title: First\n"));
    write_concept(tmp.path(), "B.md", &front(&id, "title: Second\n"));
    write_concept(tmp.path(), "C.md", &front("nope", "title: Bad id\n"));
    write_concept(tmp.path(), "D.md", &front(&id_text(2), ""));
    write_concept(tmp.path(), "E.md", "No frontmatter");
    write_concept(tmp.path(), "F.md", &front(&id_text(3), "title: [oops\n"));
    write_concept(tmp.path(), "G.txt", &front(&id_text(4), "title: Text\n"));
    fs::create_dir(tmp.path().join("Concepts/Sub")).unwrap();
    write_concept(
        tmp.path(),
        "Sub/H.md",
        &front(&id_text(5), "title: Nested\n"),
    );
    let loaded = load_all(tmp.path()).unwrap();
    assert_eq!(loaded.len(), 1);
    assert_eq!(loaded[0].title, "First");
}

#[test]
fn marks_follow_the_quote_when_text_shifts() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let text = "Intro. Water moves by osmosis. Ions cross by diffusion.";
    let find = |q: &str| {
        let s = text.find(q).unwrap() as u32;
        (s, s + q.len() as u32)
    };
    let (s1, e1) = find("Water moves by osmosis.");
    let (s2, e2) = find("Ions cross by diffusion.");
    let osmosis = item("Osmosis", "Water moves by osmosis.", s1, e1);
    save_one(tmp.path(), note, osmosis);
    let diffusion = item("Diffusion", "Ions cross by diffusion.", s2, e2);
    save_one(tmp.path(), note, diffusion);
    save_one(
        tmp.path(),
        Uuid::new_v4(),
        item("Elsewhere", "Intro.", 0, 6),
    );

    let m = marks(tmp.path(), note, text).unwrap();
    let got: Vec<_> = m
        .iter()
        .map(|m| (m.title.as_str(), m.start, m.end))
        .collect();
    assert_eq!(got, [("Osmosis", s1, e1), ("Diffusion", s2, e2)]);

    let prefix = "New paragraph here.\n\n";
    let shifted = format!("{prefix}{text}");
    let m = marks(tmp.path(), note, &shifted).unwrap();
    let n = prefix.len() as u32;
    assert_eq!((m[0].start, m[1].start), (s1 + n, s2 + n));

    let m = marks(tmp.path(), note, "Intro. Ions cross by diffusion.").unwrap();
    assert_eq!(m.len(), 1);
    assert_eq!(m[0].title, "Diffusion");
    assert!(marks(tmp.path(), note, "Nothing left.").unwrap().is_empty());
}

#[test]
fn marks_use_utf16_offsets() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let text = "🌍 Привет, мир. Фотосинтез — процесс.";
    let quote = "Фотосинтез — процесс.";
    let start = text[..text.find(quote).unwrap()].encode_utf16().count() as u32;
    let end = start + quote.encode_utf16().count() as u32;
    assert_eq!(start, 16);
    // Correct offsets are kept.
    let c = save_one(tmp.path(), note, item("Фотосинтез", quote, start, end));
    let m = marks(tmp.path(), note, text).unwrap();
    assert_eq!((m[0].start, m[0].end), (start, end));
    // After the text shifts (an emoji is two units), the quote is found again.
    let shifted = format!("🌍🌍 {text}");
    let m = marks(tmp.path(), note, &shifted).unwrap();
    assert_eq!(m.len(), 1);
    assert_eq!(m[0].concept_id, c.id);
    assert_eq!((m[0].start, m[0].end), (start + 5, end + 5));
    let units: Vec<u16> = shifted.encode_utf16().collect();
    assert_eq!(
        String::from_utf16(&units[m[0].start as usize..m[0].end as usize]).unwrap(),
        quote
    );
}

#[test]
fn delete_removes_the_file() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let a = save_one(tmp.path(), note, item("A", "q", 0, 1));
    let b = save_one(tmp.path(), note, item("B", "q", 2, 3));
    assert_eq!(
        delete(tmp.path(), Uuid::new_v4()),
        Err(Error::Concept(ConceptError::NotFound))
    );
    delete(tmp.path(), a.id).unwrap();
    assert!(!tmp.path().join("Concepts/A.md").exists());
    assert_eq!(load_all(tmp.path()).unwrap(), [b]);
    assert_eq!(
        delete(&tmp.path().join("missing"), a.id),
        Err(Error::Concept(ConceptError::NotFound))
    );
}

#[test]
fn a_rewrite_goes_to_the_file_the_concept_was_read_from() {
    let tmp = TempDir::new().unwrap();
    write_concept(
        tmp.path(),
        "Osmosis.MD",
        &format!("---\nid: {}\ntitle: Osmosis\n---\nx\n", id_text(1)),
    );
    save_one(
        tmp.path(),
        Uuid::new_v4(),
        item("Osmosis", "some passage", 1, 13),
    );
    assert_eq!(count_files(tmp.path()), 1);
    assert!(concept_file(tmp.path(), "Osmosis.MD").contains("some passage"));
}

#[test]
fn unreadable_source_items_survive_a_rewrite() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    write_concept(
        tmp.path(),
        "Osmosis.md",
        &format!(
            "---\nid: {}\ntitle: Osmosis\nsources:\n  - note: not-a-uuid\n    quote: odd\n  - just text\n---\nx\n",
            id_text(1)
        ),
    );
    let saved = save_one(tmp.path(), note, item("Osmosis", "some passage", 1, 13));
    assert_eq!(saved.sources.len(), 1);
    let text = concept_file(tmp.path(), "Osmosis.md");
    let (good, odd) = (text.find("some passage"), text.find("not-a-uuid"));
    assert!(good.is_some() && odd.is_some() && good < odd, "{text}");
    assert!(text.contains("just text"));
}

#[test]
fn oversized_input_is_rejected() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let invalid = Err(Error::Concept(ConceptError::InvalidInput));
    let mut long_quote = item("A", "q", 0, 1);
    long_quote.quote = "q".repeat(2001);
    let mut many = item("A", "q", 0, 1);
    many.requires = vec!["r".into(); 21];
    let mut long_require = item("A", "q", 0, 1);
    long_require.requires = vec!["r".repeat(201)];
    for bad in [long_quote, many, long_require] {
        assert_eq!(save(tmp.path(), note, NOTE_PATH, &[bad]), invalid);
    }
    let batch: Vec<_> = (0..501)
        .map(|n| item(&format!("C{n}"), "q", 0, 1))
        .collect();
    assert_eq!(save(tmp.path(), note, NOTE_PATH, &batch), invalid);
    let mut edge = item("A", "q", 0, 1);
    edge.quote = "q".repeat(2000);
    edge.requires = vec!["r".repeat(200); 20];
    assert!(save(tmp.path(), note, NOTE_PATH, &[edge]).is_ok());
    assert!(!tmp.path().join("Concepts").join("C0.md").exists());
}

#[cfg(unix)]
#[test]
fn links_leading_out_of_the_vault_are_refused() {
    use std::os::unix::fs::symlink;
    let (vault, outside) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let invalid = Error::Library(crate::library::Error::InvalidPath);
    let secret = format!("---\nid: {}\ntitle: Secret\n---\nx\n", id_text(9));
    fs::write(outside.path().join("Secret.md"), &secret).unwrap();

    symlink(outside.path(), vault.path().join("Concepts")).unwrap();
    assert_eq!(load_all(vault.path()).unwrap_err(), invalid);
    let one = item("A", "q", 0, 1);
    assert_eq!(
        save(vault.path(), Uuid::new_v4(), NOTE_PATH, &[one]).unwrap_err(),
        invalid
    );
    assert_eq!(
        delete(vault.path(), Uuid::from_u128(9)).unwrap_err(),
        invalid
    );
    assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 1);
    assert!(outside.path().join("Secret.md").exists());
}

#[cfg(unix)]
#[test]
fn symlinked_concept_files_are_not_followed() {
    let (vault, outside) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    fs::write(
        outside.path().join("Secret.md"),
        format!("---\nid: {}\ntitle: Secret\n---\nx\n", id_text(9)),
    )
    .unwrap();
    fs::create_dir_all(vault.path().join("Concepts")).unwrap();
    std::os::unix::fs::symlink(
        outside.path().join("Secret.md"),
        vault.path().join("Concepts").join("Secret.md"),
    )
    .unwrap();
    assert!(load_all(vault.path()).unwrap().is_empty());
}

#[test]
fn windows_reserved_names_get_a_trailing_underscore() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    for (title, file) in [
        ("CON", "CON_.md"),
        ("nul", "nul_.md"),
        ("Com1", "Com1_.md"),
        ("LPT9", "LPT9_.md"),
        ("aux.txt", "aux_.txt.md"),
        ("COM10", "COM10.md"),
        ("Console", "Console.md"),
    ] {
        let saved = save_one(tmp.path(), note, item(title, "q", 0, 1));
        assert_eq!(saved.path, format!("Concepts/{file}"));
        assert!(tmp.path().join("Concepts").join(file).exists());
    }
}

#[test]
fn save_rejects_more_than_the_batch_cap() {
    let tmp = TempDir::new().unwrap();
    let items: Vec<_> = (0..501)
        .map(|i| item(&format!("T{i}"), "q", 0, 1))
        .collect();
    let err = save(tmp.path(), Uuid::new_v4(), NOTE_PATH, &items).unwrap_err();
    assert_eq!(err, ConceptError::InvalidInput.into());
}

#[test]
fn accepted_batch_must_match_current_note_at_utf16_offsets() {
    let (_tmp, lib, docs) = crate::library::tests::indexed_vault(&[("a.md", "🍎абв")]);
    let note = docs[0].1;
    let good = item("A", "аб", 2, 4);
    for bad in [
        item("B", "аб", 1, 3),
        item("B", "аб", 3, 5),
        item("B", "аб", 2, 20),
    ] {
        assert_eq!(
            super::store::save_accepted(&lib, note, &[good.clone(), bad]).unwrap_err(),
            ConceptError::InvalidInput.into()
        );
        assert!(load_all(&lib.vault_root().unwrap()).unwrap().is_empty());
    }
    assert_eq!(
        super::store::save_accepted(&lib, note, &[good])
            .unwrap()
            .len(),
        1
    );
}

#[test]
fn saving_cannot_create_a_missing_vault() {
    let tmp = TempDir::new().unwrap();
    let missing = tmp.path().join("missing");
    assert!(save(&missing, Uuid::new_v4(), NOTE_PATH, &[item("A", "q", 0, 1)]).is_err());
    assert!(!missing.exists());
}

#[test]
fn a_redirected_concepts_folder_is_refused() {
    let tmp = TempDir::new().unwrap();
    let elsewhere = tmp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    crate::mdfile::link_dir(&elsewhere, &tmp.path().join("Concepts"));
    let refused: crate::library::Error = crate::library::Error::InvalidPath;
    let saved = save(
        tmp.path(),
        Uuid::new_v4(),
        NOTE_PATH,
        &[item("A", "q", 0, 1)],
    );
    assert_eq!(saved.unwrap_err(), refused.into());
    assert_eq!(load_all(tmp.path()).unwrap_err(), refused.into());
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
}

#[test]
fn an_absurd_end_offset_is_refused_without_building_the_text() {
    let (_tmp, lib, docs) = crate::library::tests::indexed_vault(&[("a.md", "abc")]);
    let bad = item("A", "abc", 0, u32::MAX);
    assert_eq!(
        super::store::save_accepted(&lib, docs[0].1, &[bad]).unwrap_err(),
        ConceptError::InvalidInput.into()
    );
}

#[test]
fn task_titles_aliases_and_ids_never_merge_an_extracted_concept() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let id = Uuid::new_v4();
    let note = Uuid::new_v4();
    let file = format!(
        "---\nid: {id}\ntitle: Diffusion\naliases: [Spread]\ntask: Question\n---\nMy answer."
    );
    write_concept(vault, "Card.md", &file);
    let mut accepted = item("Diffusion", "quote", 0, 5);
    accepted.existing = Some(id);
    accepted.requires = vec!["Spread".into(), "Card".into()];
    let saved = save_one(vault, note, accepted);
    assert_ne!(saved.id, id);
    assert!(saved.requires.is_empty());
    write_concept(
        vault,
        "Link.md",
        &format!(
            "---\nid: {}\ntitle: Linked\nrequires: ['[[Card]]']\n---\n",
            Uuid::new_v4()
        ),
    );
    let all = load_all(vault).unwrap();
    assert_eq!(
        all.iter().find(|c| c.title == "Linked").unwrap().requires,
        [id]
    );
    assert_eq!(concept_file(vault, "Card.md"), file);
}

#[test]
fn a_blank_task_is_no_task() {
    let tmp = TempDir::new().unwrap();
    for (n, task) in [(1, "''"), (2, "'   '"), (3, "\"\\n \\t\""), (4, "Question")] {
        write_concept(
            tmp.path(),
            &format!("{n}.md"),
            &format!(
                "---\nid: {}\ntitle: Title {n}\ntask: {task}\n---\n",
                id_text(n)
            ),
        );
    }
    let tasks: Vec<_> = load_all(tmp.path())
        .unwrap()
        .into_iter()
        .map(|c| c.task)
        .collect();
    assert_eq!(tasks, [None, None, None, Some("Question".to_owned())]);
    // A blank one is an ordinary concept: accepted concepts merge into it.
    let merged = save_one(tmp.path(), Uuid::new_v4(), item("Title 2", "quote", 0, 5));
    assert_eq!(merged.id, Uuid::from_u128(2));
}

#[test]
fn only_a_text_task_makes_a_card_and_a_foreign_task_key_survives() {
    let tmp = TempDir::new().unwrap();
    for (n, task) in [(1, "false"), (2, "3")] {
        write_concept(
            tmp.path(),
            &format!("{n}.md"),
            &format!(
                "---\nid: {}\ntitle: Title {n}\ntask: {task}\n---\n",
                id_text(n)
            ),
        );
    }
    assert!(load_all(tmp.path())
        .unwrap()
        .iter()
        .all(|c| c.task.is_none()));
    for (n, task) in [(1, "false"), (2, "3")] {
        let accepted = item(&format!("Title {n}"), "quote", 0, 5);
        let merged = save_one(tmp.path(), Uuid::new_v4(), accepted);
        assert_eq!(merged.id, Uuid::from_u128(n));
        let rewritten = concept_file(tmp.path(), &format!("{n}.md"));
        assert!(
            rewritten.contains(&format!("task: {task}\n")),
            "{rewritten}"
        );
    }
}

#[test]
fn a_link_to_stems_that_differ_only_in_case_takes_the_first_file() {
    let tmp = TempDir::new().unwrap();
    // `ß` and `ẞ` are two cases of one letter, which NTFS and ext4 keep as two files.
    for (n, name) in [(1, "Maß.md"), (2, "Maẞ.md")] {
        write_concept(
            tmp.path(),
            name,
            &format!("---\nid: {}\ntitle: Title {n}\n---\n", id_text(n)),
        );
    }
    write_concept(
        tmp.path(),
        "Z.md",
        &format!(
            "---\nid: {}\ntitle: Z\nrequires: ['[[maß]]']\n---\n",
            id_text(3)
        ),
    );
    // A file system that folds the two names holds only one of them.
    if count_files(tmp.path()) < 3 {
        return;
    }
    let all = load_all(tmp.path()).unwrap();
    assert_eq!(all[2].requires, [Uuid::from_u128(1)]);
}

#[test]
fn a_task_card_does_not_mark_its_passage_in_the_reader() {
    let tmp = TempDir::new().unwrap();
    let note = Uuid::new_v4();
    let text = "Water moves by osmosis.";
    save_one(tmp.path(), note, item("Osmosis", text, 0, 23));
    write_concept(
        tmp.path(),
        "Card.md",
        &format!(
            "---\nid: {}\ntitle: Card\ntask: Question\nsources:\n- note: {note}\n  path: {NOTE_PATH}\n  quote: {text}\n  start: 0\n  end: 23\n---\n",
            id_text(9)
        ),
    );
    let all = load_all(tmp.path()).unwrap();
    assert_eq!(all.len(), 2);
    assert!(all.iter().all(|c| c.sources.len() == 1));
    let marked: Vec<_> = marks(tmp.path(), note, text)
        .unwrap()
        .into_iter()
        .map(|m| m.title)
        .collect();
    assert_eq!(marked, ["Osmosis"]);
}

#[test]
fn a_failure_between_task_cards_leaves_whole_files() {
    let tmp = TempDir::new().unwrap();
    let cards: Vec<_> = (1..=3)
        .map(|n| TaskCard {
            id: Uuid::from_u128(n),
            title: "Same".into(),
            task: format!("Question {n}\n\n---\n\n| a | b |\n|---|---|"),
            definition: "A) 1".into(),
            sources: vec![],
        })
        .collect();
    let mut tried = 0;
    let failed = save_tasks_with(tmp.path(), &cards, |path, text| {
        tried += 1;
        if tried == 2 {
            return Err(crate::library::Error::Io);
        }
        crate::mdfile::write_atomic(path, text)
    });
    assert!(failed.is_err());
    assert_eq!(tried, 2, "nothing is tried after a failure");
    assert_eq!(count_files(tmp.path()), 1);
    let left = load_all(tmp.path()).unwrap();
    assert_eq!(left[0].task.as_deref(), Some(cards[0].task.as_str()));
    assert_eq!(left[0].definition, "A) 1");
}
