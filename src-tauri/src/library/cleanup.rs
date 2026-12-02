//! Cleanup of text extracted from books (PDF pages, EPUB chapters): words broken by
//! hyphenation and headers or footers repeated on every page.
use std::collections::{HashMap, HashSet};

const SOFT_HYPHEN: char = '\u{ad}';
/// Lines this short (in characters) can be a running header, footer or page number.
const MAX_RUNNING_CHARS: usize = 80;
/// With fewer sections a repeated line is more likely content than a running header.
const MIN_SECTIONS: usize = 3;

/// A lowercase Latin or Cyrillic (including Kazakh) letter.
fn is_lower(c: char) -> bool {
    c.is_lowercase() && (c.is_ascii() || matches!(c, '\u{df}'..='\u{24f}' | '\u{400}'..='\u{4ff}'))
}

/// Removes soft hyphens and joins words split over a line end (`спект-` + newline + `р`, or
/// `спект- р`). A hyphen with a lowercase letter on both sides is joined only when whitespace
/// follows it, so compounds written on one line (`северо-запад`) and `Алтын-` + `Орда` stay.
pub(super) fn join_words(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        let blanks = chars[i + 1..]
            .iter()
            .take_while(|c| c.is_whitespace())
            .count();
        let end = i + 1 + blanks;
        let next = chars.get(end).copied();
        // A paragraph break is never a word break.
        let one_line = chars[i + 1..end].iter().filter(|c| **c == '\n').count() <= 1;
        if c == SOFT_HYPHEN {
            // Kazakh PDFs break every syllable onto its own line after a soft hyphen.
            i = if one_line && next.is_some_and(char::is_alphabetic) {
                end
            } else {
                i + 1
            };
        } else if c == '-'
            && blanks > 0
            && one_line
            && out.chars().next_back().is_some_and(is_lower)
            && next.is_some_and(is_lower)
        {
            i = end;
        } else {
            out.push(c);
            i += 1;
        }
    }
    out
}

/// The line without digits (so `Физика 8` and `Физика 9` match), or `None` when it is too long
/// or has no letters. A bare page number gives an empty key.
fn running_key(line: &str) -> Option<String> {
    let line = line.trim();
    if line.is_empty() || line.chars().count() >= MAX_RUNNING_CHARS {
        return None;
    }
    let words: Vec<&str> = line
        .split(|c: char| c.is_whitespace() || c.is_ascii_digit())
        .filter(|w| !w.is_empty())
        .collect();
    if words.is_empty() {
        return Some(String::new());
    }
    let key = words.join(" ");
    key.chars().any(char::is_alphabetic).then_some(key)
}

/// Removes short lines (running headers, footers, page numbers) that occur in more than half of
/// the sections of a book.
pub(super) fn drop_running_lines(sections: &mut [String]) {
    if sections.len() < MIN_SECTIONS {
        return;
    }
    let mut seen: HashMap<String, usize> = HashMap::new();
    for section in sections.iter() {
        let keys: HashSet<String> = section.lines().filter_map(running_key).collect();
        for key in keys {
            *seen.entry(key).or_default() += 1;
        }
    }
    let total = sections.len();
    seen.retain(|_, n| *n * 2 > total);
    if seen.is_empty() {
        return;
    }
    for section in sections.iter_mut() {
        let kept: Vec<&str> = section
            .lines()
            .filter(|line| !running_key(line).is_some_and(|key| seen.contains_key(&key)))
            .collect();
        *section = kept.join("\n");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn soft_hyphens_and_syllable_breaks_vanish() {
        assert_eq!(
            join_words("кине\u{ad}\nти\u{ad}\nка\u{ad}\nлық"),
            "кинетикалық"
        );
        assert_eq!(join_words("Пас\u{ad}каль"), "Паскаль");
        // Nothing to join to: only the invisible character goes.
        assert_eq!(join_words("конец\u{ad}\n\nНовый"), "конец\n\nНовый");
    }

    #[test]
    fn line_end_hyphenation_is_joined() {
        assert_eq!(join_words("спект-\nр света"), "спектр света");
        assert_eq!(join_words("спект- р света"), "спектр света");
        assert_eq!(join_words("galvano-\r\n  plating"), "galvanoplating");
        assert_eq!(join_words("қол-\nданылады"), "қолданылады");
    }

    #[test]
    fn real_compounds_and_dashes_stay() {
        for text in [
            "Алтын-Орда",
            "северо-запад",
            "Алтын-\nОрда",
            "слово - слово",
            "слово -\nслово",
            "- пункт списка\n- ещё",
            "конец-\n\nабзац",
            "x-1 y",
        ] {
            assert_eq!(join_words(text), text, "{text}");
        }
    }

    fn pages(n: usize, extra: impl Fn(usize) -> String) -> Vec<String> {
        (1..=n)
            .map(|i| {
                format!(
                    "Физика 8 сынып\n\n{}\n\n{extra}\n{i}",
                    i * 7,
                    extra = extra(i)
                )
            })
            .collect()
    }

    #[test]
    fn lines_repeated_on_most_pages_are_dropped() {
        let mut sections = pages(4, |i| format!("Текст страницы {}", "а".repeat(i)));
        drop_running_lines(&mut sections);
        for (i, s) in sections.iter().enumerate() {
            assert!(!s.contains("Физика") && !s.trim_end().ends_with(&(i + 1).to_string()));
            assert!(s.contains("Текст страницы"), "{s}");
        }
    }

    #[test]
    fn rare_short_lines_and_long_lines_stay() {
        let long = "Этот заголовок повторяется везде, но он слишком длинный для колонтитула, ведь это обычное предложение";
        let mut sections: Vec<String> = (0..4)
            .map(|i| {
                let rare = if i == 0 { "Только тут" } else { "" };
                format!("{long}\n{rare}\nуникальное {}", "б".repeat(i))
            })
            .collect();
        drop_running_lines(&mut sections);
        assert!(sections.iter().all(|s| s.contains(long)));
        assert!(sections[0].contains("Только тут"));
        // Two sections are too few to tell a header from content.
        let mut two = vec!["Шапка\nа".to_owned(), "Шапка\nб".to_owned()];
        drop_running_lines(&mut two);
        assert_eq!(two[0], "Шапка\nа");
    }
}
