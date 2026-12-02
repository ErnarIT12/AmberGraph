//! Cheap checks on a drafted item, before a model call is spent verifying it. Formulas are
//! checked for their delimiters and braces only: the UI renders every item with KaTeX before
//! using it, which is the real judge of command names.
use super::{
    blueprint::Subject,
    model::{Content, Item, Lang},
    Reason,
};

/// Letters Kazakh Cyrillic has and Russian does not.
const KAZAKH: &str = "әғқңөұүһі";
/// A shorter correct option (a date, a symbol) appears in stems for honest reasons.
const MIN_GIVEAWAY: usize = 8;

// The language thresholds come from the passages of `library/rag_eval/` (135 Russian, 131
// Kazakh). Kazakh-only letters are 0.1% of the Cyrillic letters of the Russian ones, at most
// 2.3% in a passage and 7.3% in a sentence full of names ("Абай Құнанбайұлы"). They are 16% of
// the Kazakh ones and at least 7.9% in 128 of 131 passages; the other 3 (137 to 203 letters)
// are made of short sentences without any. Each of the 111 Kazakh sentences of 60 letters or
// more has at least 7.8%.
/// Above this share of Kazakh-only letters a text is not Russian.
const RUSSIAN_MAX_PERCENT: usize = 10;
/// Below this share of Kazakh-only letters a text is not Kazakh.
const KAZAKH_MIN_PERCENT: usize = 4;
/// Letters from which a mostly Latin text is refused.
const MIN_LATIN_JUDGED: usize = 20;
/// Letters from which a text can be too Kazakh to be Russian.
const MIN_RUSSIAN_JUDGED: usize = 40;
/// Cyrillic letters from which the lack of Kazakh-only letters means something.
const MIN_KAZAKH_JUDGED: usize = 60;

/// Every Markdown field of the item.
fn texts(item: &Item) -> Vec<&str> {
    let mut out = explanations(item);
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
                out.push(&q.stem);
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

/// The item's explanation and, in a context block, each question's.
fn explanations(item: &Item) -> Vec<&str> {
    let mut out = vec![item.explanation.as_str()];
    if let Content::Context { questions, .. } = &item.content {
        out.extend(questions.iter().map(|q| q.explanation.as_str()));
    }
    out
}

fn plain(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// `needle` stands in `text` as whole words, not inside longer ones.
fn quotes(text: &str, needle: &str) -> bool {
    text.match_indices(needle).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + needle.len()..].chars().next();
        !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric)
    })
}

/// The stem quotes the correct option and none of the wrong ones.
fn quotes_key<'a>(stem: &str, options: impl IntoIterator<Item = &'a String>, key: &[u8]) -> bool {
    let stem = plain(stem);
    let (mut right, mut wrong) = (false, false);
    for (i, option) in options.into_iter().enumerate() {
        let option = plain(option);
        let option = option.trim_end_matches('.');
        if option.chars().count() >= MIN_GIVEAWAY && quotes(&stem, option) {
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

/// Where the run of backticks closing a code span of `ticks` backticks ends.
fn code_end(chars: &[char], from: usize, ticks: usize) -> Option<usize> {
    let mut at = from;
    while at < chars.len() {
        let run = chars[at..].iter().take_while(|&&c| c == '`').count();
        if run == ticks {
            return Some(at + run);
        }
        at += run.max(1);
    }
    None
}

/// The text without its code and formulas. `None` when a formula does not close with the
/// delimiter that opened it (a run of exactly `$` or `$$`) or its braces do not balance.
fn prose(text: &str) -> Option<String> {
    let chars: Vec<char> = text.chars().collect();
    let (mut out, mut at) = (String::new(), 0);
    // The length of the open formula's delimiter, and its brace depth.
    let (mut formula, mut depth) = (None, 0u32);
    while let Some(&c) = chars.get(at) {
        let next = chars.get(at + 1);
        let mut step = 1;
        match (c, formula) {
            ('\\', _) => step = 2,
            ('`', None) => {
                let ticks = chars[at..].iter().take_while(|&&c| c == '`').count();
                step = code_end(&chars, at + ticks, ticks).map_or(ticks, |end| end - at);
                out.push(' ');
            }
            ('$', None) => {
                step = if next == Some(&'$') { 2 } else { 1 };
                (formula, depth) = (Some(step), 0);
            }
            ('$', Some(length)) => {
                // As the UI reads it, `$a$$b$` is not two formulas.
                let run = chars[at..].iter().take_while(|&&c| c == '$').count();
                if depth != 0 || run != length {
                    return None;
                }
                (formula, step) = (None, length);
                out.push(' ');
            }
            ('{', Some(_)) => depth += 1,
            ('}', Some(_)) => depth = depth.checked_sub(1)?,
            (_, None) => out.push(c),
            _ => {}
        }
        at += step;
    }
    formula.is_none().then_some(out)
}

/// Whether the prose of an explanation reads as `lang`. A short one cannot be judged.
fn reads_as(text: &str, lang: Lang, foreign_language: bool) -> bool {
    let (mut latin, mut cyrillic, mut kazakh) = (0usize, 0usize, 0usize);
    for c in text.chars().flat_map(char::to_lowercase) {
        if ('\u{400}'..='\u{4ff}').contains(&c) {
            cyrillic += 1;
            kazakh += usize::from(KAZAKH.contains(c));
        } else if c.is_ascii_lowercase() || ('\u{df}'..='\u{24f}').contains(&c) {
            latin += 1;
        }
    }
    let letters = latin + cyrillic;
    if letters < MIN_LATIN_JUDGED {
        return true;
    }
    // An explanation of a foreign language quotes it at length; it still needs its own words.
    let mostly_latin = if foreign_language {
        cyrillic * 5 < letters
    } else {
        latin > cyrillic
    };
    !mostly_latin
        && match lang {
            Lang::Ru => {
                letters < MIN_RUSSIAN_JUDGED || kazakh * 100 <= cyrillic * RUSSIAN_MAX_PERCENT
            }
            Lang::Kk => {
                cyrillic < MIN_KAZAKH_JUDGED || kazakh * 100 >= cyrillic * KAZAKH_MIN_PERCENT
            }
        }
}

pub fn check(item: &Item, subject: Subject) -> Result<(), Reason> {
    item.validate(subject).map_err(|_| Reason::Invalid)?;
    if gives_away(&item.content) {
        return Err(Reason::GivesAway);
    }
    if texts(item).into_iter().any(|text| prose(text).is_none()) {
        return Err(Reason::Maths);
    }
    let foreign = matches!(
        subject,
        Subject::ForeignLanguageEnglish
            | Subject::ForeignLanguageGerman
            | Subject::ForeignLanguageFrench
    );
    let reads = |text| prose(text).is_some_and(|p| reads_as(&p, item.lang, foreign));
    // Only explanations: stems of language subjects are in the language being tested.
    if !explanations(item).into_iter().all(reads) {
        return Err(Reason::Language);
    }
    Ok(())
}
