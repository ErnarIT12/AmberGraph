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

pub(super) fn analyze(text: &str, stemmer: &Stemmer) -> (&'static str, String) {
    let lower = text.to_lowercase();
    let cyrillic = lower
        .chars()
        .filter(|c| ('а'..='я').contains(c) || *c == 'ё')
        .count();
    let latin = lower.chars().filter(char::is_ascii_alphabetic).count();
    let lang = if lower.contains(['ә', 'ғ', 'қ', 'ң', 'ө', 'ұ', 'ү', 'һ', 'і']) {
        "kk"
    } else if cyrillic > 0 && cyrillic >= latin {
        "ru"
    } else {
        "other"
    };
    let tokens = words(&lower)
        .map(|w| {
            if lang == "ru" {
                stemmer.stem(w)
            } else {
                w.into()
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    (lang, tokens)
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Hit {
    pub document_id: String,
    pub title: String,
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
    let lower = query.to_lowercase();
    let mut seen = std::collections::HashSet::new();
    // Only generated literals and operators reach MATCH.
    let mut clauses = words(&lower)
        .filter(|word| !matches!(mode, Words::Any) || seen.insert(*word))
        .map(|word| {
            let stem = stemmer.stem(word);
            format!("(ru:\"{stem}\" OR kk:\"{word}\"* OR other:\"{word}\")")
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
    let mut statement=db.prepare(&format!("SELECT d.id,d.title,c.text,c.start,c.end,
        CASE c.lang WHEN 'ru' THEN highlight(terms,0,'[',']') WHEN 'kk' THEN highlight(terms,1,'[',']')
        ELSE highlight(terms,2,'[',']') END, c.start_utf16, c.end_utf16
        FROM terms JOIN chunks c ON c.id=terms.rowid JOIN documents d ON d.id=c.document_id
        WHERE terms MATCH ? {restriction} ORDER BY bm25(terms),d.id,c.start LIMIT ?"))?;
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
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
