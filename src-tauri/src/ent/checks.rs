//! Cheap checks on a drafted item, before a model call is spent verifying it.
use super::{
    blueprint::Subject,
    model::{Content, Item, Lang},
    Reason,
};

/// Letters Kazakh Cyrillic has and Russian does not.
const KAZAKH: &str = "әғқңөұүһі";
/// A shorter correct option (a date, a symbol) appears in stems for honest reasons.
const MIN_GIVEAWAY: usize = 8;

/// Every Markdown field of the item.
fn texts(item: &Item) -> Vec<&str> {
    let mut out = vec![item.explanation.as_str()];
    match &item.content {
        Content::Single { stem, options, .. } => {
            out.push(stem);
            out.extend(options.iter().map(String::as_str));
        }
        Content::Context {
            stimulus,
            questions,
        } => {
            out.push(stimulus);
            for q in questions {
                out.extend([q.stem.as_str(), q.explanation.as_str()]);
                out.extend(q.options.iter().map(String::as_str));
            }
        }
        Content::Matching {
            stem, left, right, ..
        } => {
            out.push(stem);
            out.extend(left.iter().chain(right).map(String::as_str));
        }
        Content::Multiple { stem, options, .. } => {
            out.push(stem);
            out.extend(options.iter().map(String::as_str));
        }
    }
    out
}

fn plain(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// The stem quotes the correct option and none of the wrong ones.
fn quotes_key<'a>(stem: &str, options: impl IntoIterator<Item = &'a String>, key: &[u8]) -> bool {
    let stem = plain(stem);
    let (mut right, mut wrong) = (false, false);
    for (i, option) in options.into_iter().enumerate() {
        let option = plain(option);
        let option = option.trim_end_matches('.');
        if option.chars().count() >= MIN_GIVEAWAY && stem.contains(option) {
            if key.iter().any(|&k| usize::from(k) == i) {
                right = true;
            } else {
                wrong = true;
            }
        }
    }
    right && !wrong
}

fn gives_away(content: &Content) -> bool {
    match content {
        Content::Single {
            stem,
            options,
            correct,
        } => quotes_key(stem, options, &[*correct]),
        Content::Context { questions, .. } => questions
            .iter()
            .any(|q| quotes_key(&q.stem, &q.options, &[q.correct])),
        Content::Multiple {
            stem,
            options,
            correct,
        } => quotes_key(stem, options, correct),
        Content::Matching { .. } => false,
    }
}

/// `$` delimiters pair up and the braces inside each formula balance.
fn maths_ok(text: &str) -> bool {
    let mut chars = text.chars().peekable();
    let (mut formula, mut depth) = (false, 0i32);
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                chars.next();
            }
            '$' => {
                // `$$` is one delimiter.
                chars.next_if_eq(&'$');
                if formula && depth != 0 {
                    return false;
                }
                formula = !formula;
            }
            '{' if formula => depth += 1,
            '}' if formula => {
                depth -= 1;
                if depth < 0 {
                    return false;
                }
            }
            _ => {}
        }
    }
    !formula
}

/// The explanation is in the item's language. Only the explanation: stems of language
/// subjects are in the language being tested, and names keep their own spelling.
fn language_ok(item: &Item) -> bool {
    let (mut cyrillic, mut kazakh) = (0usize, 0usize);
    for c in item.explanation.chars().flat_map(char::to_lowercase) {
        if KAZAKH.contains(c) {
            kazakh += 1;
        }
        if ('\u{400}'..='\u{4ff}').contains(&c) {
            cyrillic += 1;
        }
    }
    // Formulas and terms alone are too little to judge.
    if cyrillic < 20 {
        return true;
    }
    match item.lang {
        Lang::Kk => kazakh > 0,
        // A Russian text quotes a Kazakh name now and then.
        Lang::Ru => kazakh * 20 < cyrillic,
    }
}

pub fn check(item: &Item, subject: Subject) -> Result<(), Reason> {
    item.validate(subject).map_err(|_| Reason::Invalid)?;
    if gives_away(&item.content) {
        return Err(Reason::GivesAway);
    }
    if !texts(item).into_iter().all(maths_ok) {
        return Err(Reason::Maths);
    }
    if !language_ok(item) {
        return Err(Reason::Language);
    }
    Ok(())
}
