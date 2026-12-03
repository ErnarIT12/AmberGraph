use super::*;
use rusqlite::{params_from_iter, types::Value, Connection};
use rust_stemmers::{Algorithm, Stemmer};

pub(super) fn chunks(text: &str) -> impl Iterator<Item = (usize, usize)> + '_ {
    let mut start = 0;
    std::iter::from_fn(move || {
        while start < text.len() {
            let rest = &text[start..];
            let mut end = rest.len();
            let mut paragraph = None;
            let mut space = None;
            let mut line_start = true;
            for (count, (i, c)) in rest.char_indices().enumerate() {
                if i > 0
                    && line_start
                    && c == '#'
                    && rest[i..].trim_start_matches('#').starts_with(' ')
                {
                    end = i;
                    break;
                }
                if count == 1200 {
                    end = paragraph.or(space).unwrap_or(i);
                    break;
                }
                if count >= 800 && c.is_whitespace() {
                    space = Some(i + c.len_utf8());
                    if c == '\n' && rest[i + 1..].starts_with(['\n', '\r']) {
                        paragraph = space;
                    }
                }
                line_start = c == '\n';
            }
            let raw = &rest[..end];
            let from = start + raw.len() - raw.trim_start().len();
            start += end;
            let body = raw.trim();
            if !body.is_empty() {
                return Some((from, from + body.len()));
            }
        }
        None
    })
}

pub(super) fn russian() -> Stemmer {
    Stemmer::create(Algorithm::Russian)
}

fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
}

/// Lowercase, with ё folded into е: books drop its dots as often as they print them.
fn fold(text: &str) -> String {
    text.to_lowercase().replace('ё', "е")
}

fn has_kazakh_letters(word: &str) -> bool {
    word.contains(['ә', 'ғ', 'қ', 'ң', 'ө', 'ұ', 'ү', 'һ', 'і'])
}

/// The index terms of one folded word, the same for notes and queries. A Cyrillic word
/// without a Kazakh letter may be Russian or Kazakh, so it gets both readings; the prefixes keep
/// the Russian stems (r), Kazakh forms (k) and everything else (x) apart. A stem spelt like a
/// common word is left out: it would match every note with that word (приём → при, қайда → қай).
fn readings(word: &str, russian: &Stemmer) -> Vec<String> {
    let kazakh = has_kazakh_letters(word);
    if !kazakh && !word.chars().all(|c| matches!(c, 'а'..='я')) {
        return vec![format!("x{word}")];
    }
    let mut terms = Vec::new();
    if !kazakh {
        let stem = russian.stem(word);
        let common = stem != word && STOP_WORDS.contains(&stem.as_ref());
        // The word is also kept whole when its stem is left out, and when it ends in -ем, which
        // Snowball takes for an ending: «объем» (объём) would miss «объёма».
        if common || (word.ends_with("ем") && stem != word) {
            terms.push(format!("r{word}"));
        }
        if !common {
            terms.push(format!("r{stem}"));
        }
    }
    // The whole word too: a bare name can look suffixed (Қазақстан ends in -тан).
    terms.push(format!("k{word}"));
    terms.extend(
        kazakh::stems(word)
            .into_iter()
            .filter(|form| !STOP_WORDS.contains(&form.as_str()))
            .map(|form| format!("k{form}")),
    );
    terms
}

pub(super) fn analyze(text: &str, stemmer: &Stemmer) -> String {
    // FTS5 splits tokens at `|`, while `snippet` splits its marked copy at spaces only, so
    // a hit on any reading of a word lands on that word.
    words(text)
        .map(|word| readings(&fold(word), stemmer).join("|"))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Common Russian and Kazakh words, left out of queries.
const STOP_WORDS: &[&str] = &[
    // Russian
    "а",
    "в",
    "во",
    "для",
    "до",
    "же",
    "за",
    "и",
    "из",
    "или",
    "к",
    "как",
    "ко",
    "ли",
    "на",
    "не",
    "но",
    "о",
    "об",
    "от",
    "по",
    "при",
    "с",
    "со",
    "у",
    "что",
    "это",
    // Kazakh (мен, да, де, та, те and не are spelt like Russian words too)
    "бен",
    "бұл",
    "да",
    "де",
    "және",
    "қалай",
    "қай",
    "қандай",
    "мен",
    "неге",
    "немесе",
    "ол",
    "пен",
    "та",
    "те",
    "туралы",
    "үшін",
];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Hit {
    pub document_id: String,
    pub title: String,
    /// The pages of a book on which the passage starts and ends, where its note marks them.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page_end: Option<u32>,
    pub chunk_id: String,
    pub snippet: String,
    pub start: i64,
    pub end: i64,
    pub start_utf16: i64,
    pub end_utf16: i64,
}

// SQLite marks normalized tokens. Project those marks onto the original words
// so citations show the inflected forms, punctuation and casing in the note.
pub(super) fn snippet(text: &str, marked: &str) -> String {
    let mut active = false;
    let spans: Vec<_> = words(text)
        .zip(marked.split_ascii_whitespace())
        .map(|(word, token)| {
            active |= token.contains('[');
            let matched = active;
            if token.contains(']') {
                active = false;
            }
            let start = word.as_ptr() as usize - text.as_ptr() as usize;
            (start, start + word.len(), matched)
        })
        .collect();
    let Some(first) = spans.iter().position(|s| s.2) else {
        return text.chars().take(150).collect();
    };
    let lo = first.saturating_sub(6);
    let hi = (first + 12).min(spans.len());
    let mut pos = spans[lo].0;
    let mut out = String::new();
    for &(start, end, matched) in &spans[lo..hi] {
        out.push_str(&text[pos..start]);
        if matched {
            out.push('⟦');
        }
        out.push_str(&text[start..end]);
        if matched {
            out.push('⟧');
        }
        pos = end;
    }
    out
}

pub(super) fn chunk_id(document_id: &str, start: i64) -> String {
    format!("{document_id}:{start}")
}

/// How query words combine: every word must match, or any (ranked by bm25).
#[derive(Clone, Copy)]
pub(super) enum Words {
    All,
    Any,
}

pub fn find(db: &Connection, query: &str, limit: u32) -> Result<Vec<Hit>> {
    find_in(db, query, limit, None, Words::All)
}

/// `docs` restricts the search to those document ids.
pub(super) fn find_in(
    db: &Connection,
    query: &str,
    limit: u32,
    docs: Option<&[String]>,
    mode: Words,
) -> Result<Vec<Hit>> {
    if query.len() > 2048 {
        return Err(Error::InvalidQuery);
    }
    let stemmer = russian();
    let lower = fold(query);
    // «ЮНЕСКО-ның», «КСР-і», «100-ге»: an ending hyphened to a word is not searched for. One
    // written by itself («-лар жалғауы») is what the question is about.
    let typed: Vec<&str> = words(&lower)
        .filter(|word| {
            let before = &lower[..word.as_ptr() as usize - lower.as_ptr() as usize];
            let hyphened = before
                .strip_suffix('-')
                .is_some_and(|stem| stem.ends_with(char::is_alphanumeric));
            !(hyphened && kazakh::is_ending(word))
        })
        .collect();
    let mut searched: Vec<&str> = typed
        .iter()
        .copied()
        .filter(|word| !STOP_WORDS.contains(word))
        .collect();
    // A library search for nothing but common words still means those words.
    if searched.is_empty() && matches!(mode, Words::All) {
        searched = typed;
    }
    let mut seen = std::collections::HashSet::new();
    // Only generated literals and operators reach MATCH.
    let mut clauses = searched
        .into_iter()
        .filter(|word| !matches!(mode, Words::Any) || seen.insert(*word))
        .map(|word| {
            // A long word also matches as a prefix of the whole word: whatever is typed in
            // library search, and in retrieval Kazakh words, whose endings are not all known
            // (a Russian one on a Kazakh name: Жәнібек, Жәнібека). Short prefixes are noise,
            // and a longer number is another number.
            let prefix = word.chars().count() >= 5
                && word.contains(char::is_alphabetic)
                && (matches!(mode, Words::All) || has_kazakh_letters(word));
            let terms: Vec<_> = readings(word, &stemmer)
                .into_iter()
                .map(|term| {
                    // The whole word (k or x), never a Russian stem.
                    let star = if prefix && !term.starts_with('r') && &term[1..] == word {
                        "*"
                    } else {
                        ""
                    };
                    format!(r#""{term}"{star}"#)
                })
                .collect();
            format!("({})", terms.join(" OR "))
        })
        .collect::<Vec<_>>();
    if clauses.is_empty() || limit == 0 {
        return Ok(Vec::new());
    }
    if clauses.len() > 32 {
        if matches!(mode, Words::All) {
            return Err(Error::InvalidQuery);
        }
        clauses.truncate(32);
    }
    let separator = if matches!(mode, Words::All) {
        " AND "
    } else {
        " OR "
    };
    let mut args = vec![Value::from(clauses.join(separator))];
    let restriction = docs.map_or(String::new(), |docs| {
        args.extend(docs.iter().cloned().map(Value::from));
        format!("AND d.id IN ({})", vec!["?"; docs.len()].join(","))
    });
    args.push(Value::from(i64::from(limit.min(100))));
    let mut statement = db.prepare(&format!(
        "SELECT d.id,d.title,c.text,c.start,c.end,
        highlight(terms,0,'[',']'), c.start_utf16, c.end_utf16, c.page, c.page_end
        FROM terms JOIN chunks c ON c.id=terms.rowid JOIN documents d ON d.id=c.document_id
        WHERE terms MATCH ? {restriction} ORDER BY bm25(terms),d.id,c.start LIMIT ?"
    ))?;
    let rows = statement.query_map(params_from_iter(args), |r| {
        let id: String = r.get(0)?;
        let start: i64 = r.get(3)?;
        Ok(Hit {
            chunk_id: chunk_id(&id, start),
            document_id: id,
            title: r.get(1)?,
            snippet: snippet(&r.get::<_, String>(2)?, &r.get::<_, String>(5)?),
            start,
            end: r.get(4)?,
            start_utf16: r.get(6)?,
            end_utf16: r.get(7)?,
            page: r.get(8)?,
            page_end: r.get(9)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::tests::indexed_vault;

    fn titles(db: &Connection, query: &str, mode: Words) -> Vec<String> {
        let hits = find_in(db, query, 10, None, mode).unwrap();
        let mut titles: Vec<_> = hits.into_iter().map(|hit| hit.title).collect();
        titles.sort();
        titles
    }

    #[test]
    fn mixed_readings_match_and_highlight_the_original_words() {
        let (_temp, lib, _) = indexed_vault(&[
            ("mixed.md", "В Қазақстан свод законов и жайлауда."),
            ("kk.md", "Мемлекеттің тарихы."),
        ]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        let hits = find(&db, "на Қазақстан и законы жайлау", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].snippet, "В ⟦Қазақстан⟧ свод ⟦законов⟧ и ⟦жайлауда⟧");
        for mode in [Words::All, Words::Any] {
            let hits = find_in(&db, "мемлекетте", 10, None, mode).unwrap();
            assert_eq!(hits.len(), 1);
            assert_eq!(hits[0].snippet, "⟦Мемлекеттің⟧ тарихы");
            assert_eq!(titles(&db, "законы және мен бұл", mode), ["mixed"]);
            assert!(titles(&db, "мем", mode).is_empty());
        }
    }

    #[test]
    fn kazakh_forms_meet_each_other() {
        for (note, query) in [
            ("хандықтың", "хандығы"),
            ("Көлдердегі", "көл"),
            ("Алматы", "Алматыда"),
            ("Қарағанды", "Қарағандыда"),
            // A Russian ending on a Kazakh name: only the prefix reaches it.
            ("Жәнібека", "Жәнібек"),
        ] {
            let (_temp, lib, _) = indexed_vault(&[("note.md", note)]);
            let db = lib.connection(&lib.vault().unwrap()).unwrap();
            for mode in [Words::All, Words::Any] {
                let hits = find_in(&db, query, 10, None, mode).unwrap();
                assert_eq!(hits.len(), 1, "{query} -> {note}");
                assert_eq!(hits[0].snippet, format!("⟦{note}⟧"));
            }
        }
    }

    #[test]
    fn kazakh_endings_join_the_forms_of_a_word_and_keep_other_words_apart() {
        let stemmer = russian();
        let meet = |a: &str, b: &str| {
            let b = readings(b, &stemmer);
            readings(a, &stemmer).iter().any(|term| b.contains(term))
        };
        for (a, b) in [
            ("көтеріліс", "көтерілісі"),
            ("құрылыс", "құрылысы"),
            ("құрылыс", "құрылысының"),
            ("құрылысы", "құрылысының"),
            ("облыс", "облысы"),
            ("қозғалыс", "қозғалысы"),
            ("өріс", "өрісі"),
            ("соғыс", "соғысы"),
            ("аудан", "ауданы"),
            ("орман", "орманы"),
            ("өзен", "өзені"),
            ("электрон", "электроны"),
            ("аумақ", "аумағы"),
            ("бөлік", "бөлігі"),
            ("топырақ", "топырағы"),
            ("жапырақ", "жапырағы"),
            ("жүрек", "жүрегі"),
            ("тізбек", "тізбегі"),
            ("мектеп", "мектебі"),
            ("хандық", "хандығы"),
            ("хандық", "хандығымыз"),
            ("хандығы", "хандығымыз"),
        ] {
            assert!(meet(a, b), "{a} and {b} must meet");
        }
        for (a, b) in [
            // -сы and -ны only follow a vowel.
            ("қарсы", "қар"),
            ("барсы", "бар"),
            ("весны", "вес"),
            ("видны", "вид"),
            ("полны", "пол"),
            // -сыз turns a word into its opposite; -ым is not stripped.
            ("теңсіз", "тең"),
            ("қысым", "қыс"),
            // -н and -нда follow a possessive vowel.
            ("қазан", "қаза"),
            ("команда", "кома"),
            // -ды cannot follow a vowel, -ты needs a voiceless consonant, -ге cannot follow one
            // (the dative of мектеп is мектепке).
            ("обеды", "обе"),
            ("карты", "кар"),
            ("мектепге", "мектеп"),
            // A root keeps three letters.
            ("суға", "су"),
        ] {
            assert!(!meet(a, b), "{a} and {b} must not meet");
        }
    }

    #[test]
    fn yo_and_ye_are_one_letter() {
        for (note, query) in [
            ("учёные", "ученые"),
            ("ученые", "учёные"),
            ("объёма", "объем"),
            ("объема", "объём"),
            ("пчела", "пчёлы"),
            ("Пчёлы", "пчела"),
        ] {
            let (_temp, lib, _) = indexed_vault(&[("note.md", note)]);
            let db = lib.connection(&lib.vault().unwrap()).unwrap();
            for mode in [Words::All, Words::Any] {
                let hits = find_in(&db, query, 10, None, mode).unwrap();
                assert_eq!(hits.len(), 1, "{query} -> {note}");
                assert_eq!(hits[0].snippet, format!("⟦{note}⟧"));
            }
        }
    }

    #[test]
    fn a_stem_spelt_like_a_common_word_is_dropped() {
        for (note, query) in [
            ("при", "приём"),
            ("на", "наём"),
            ("за", "заём"),
            ("по", "поём"),
            ("қай", "қайда"),
            ("мен", "менде"),
        ] {
            let (_temp, lib, _) = indexed_vault(&[("note.md", note)]);
            let db = lib.connection(&lib.vault().unwrap()).unwrap();
            for mode in [Words::All, Words::Any] {
                assert!(titles(&db, query, mode).is_empty(), "{query} -> {note}");
            }
        }
        let (_temp, lib, _) = indexed_vault(&[("of.md", "приёма"), ("plain.md", "прием")]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for mode in [Words::All, Words::Any] {
            assert_eq!(titles(&db, "приём", mode), ["of", "plain"]);
        }
    }

    #[test]
    fn library_search_completes_a_long_typed_word_in_any_script() {
        let (_temp, lib, _) = indexed_vault(&[
            ("latin.md", "Photosynthesis"),
            ("russian.md", "Законодательство"),
            ("kazakh.md", "Қазақстандықтар"),
        ]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for (query, title) in [
            ("photo", "latin"),
            ("закон", "russian"),
            ("қазақ", "kazakh"),
        ] {
            assert_eq!(titles(&db, query, Words::All), [title], "{query}");
        }
        // Retrieval completes Kazakh words only.
        assert!(titles(&db, "photo закон", Words::Any).is_empty());
    }

    #[test]
    fn a_number_is_not_completed() {
        let (_temp, lib, _) = indexed_vault(&[("number.md", "100000")]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for mode in [Words::All, Words::Any] {
            assert!(titles(&db, "10000", mode).is_empty());
        }
    }

    #[test]
    fn an_ending_after_a_hyphen_is_not_searched_for() {
        let (_temp, lib, _) = indexed_vault(&[("unesco.md", "ЮНЕСКО-ның тізімі.")]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for mode in [Words::All, Words::Any] {
            assert_eq!(titles(&db, "ЮНЕСКО-ға", mode), ["unesco"]);
        }
        // Only after a hyphen: on its own it is a word like any other.
        assert!(titles(&db, "ЮНЕСКО ға", Words::All).is_empty());
    }

    #[test]
    fn an_ending_asked_about_by_itself_is_searched_for() {
        let (_temp, lib, _) = indexed_vault(&[
            ("suffix.md", "Көптік жалғауы: -лар."),
            ("other.md", "Көптік."),
        ]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for mode in [Words::All, Words::Any] {
            assert_eq!(titles(&db, "-лар", mode), ["suffix"]);
        }
        assert_eq!(titles(&db, "көптік -лар", Words::All), ["suffix"]);
    }

    #[test]
    fn a_library_search_takes_32_words_at_most() {
        let (_temp, lib, _) = indexed_vault(&[("law.md", "Закон.")]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        let words: Vec<_> = (1..=32).map(|n| format!("w{n}")).collect();
        let query = format!("{} закон", words.join(" "));
        assert!(matches!(
            find_in(&db, &query, 10, None, Words::All),
            Err(Error::InvalidQuery)
        ));
        assert!(titles(&db, &query, Words::Any).is_empty());
    }

    #[test]
    fn stop_words_count_only_when_a_library_search_has_nothing_else() {
        let (_temp, lib, _) =
            indexed_vault(&[("common.md", "и в на және мен бұл"), ("law.md", "Закон.")]);
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        for mode in [Words::All, Words::Any] {
            assert_eq!(titles(&db, "закон и бұл", mode), ["law"]);
        }
        assert_eq!(titles(&db, "және мен", Words::All), ["common"]);
        assert!(titles(&db, "және мен", Words::Any).is_empty());
    }
}
