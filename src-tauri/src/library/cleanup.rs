//! Cleanup of text extracted from books (PDF pages, EPUB chapters): words broken by
//! hyphenation and headers or footers repeated on every page. Both steps lean towards leaving
//! text alone: a missed join or header is a nuisance, a lost or fused word is corruption.
use std::collections::{HashMap, HashSet};

const SOFT_HYPHEN: char = '\u{ad}';
/// Lines this short (in characters) can be a running header or footer.
const MAX_RUNNING_CHARS: usize = 80;
/// With fewer pages a repeated line is more likely content than a running header.
const MIN_SECTIONS: usize = 3;
/// Non-empty lines looked at on each side of a page.
const EDGE_LINES: usize = 2;
/// A page needs more lines than its two edges together, so that something is left between them.
const MIN_PAGE_LINES: usize = 2 * EDGE_LINES + 1;
/// Longer sections are reflowed chapters, not pages: their edges are not page headers.
const MAX_PAGE_BYTES: usize = 20_000;
/// Longest bare number taken for a page number; a year or a quantity is content.
const MAX_PAGE_NUMBER_DIGITS: usize = 3;

/// A Latin or Cyrillic (including Kazakh) letter.
fn is_letter(c: char) -> bool {
    c.is_alphabetic() && (c.is_ascii() || matches!(c, '\u{c0}'..='\u{24f}' | '\u{400}'..='\u{4ff}'))
}

fn is_hyphen(c: char) -> bool {
    matches!(c, '-' | '\u{2010}')
}

/// Words that follow a suspended hyphen (`электро- и магнитные`): the hyphen is not a break.
const CONJUNCTIONS: [&str; 11] = [
    "и",
    "или",
    "а",
    "но",
    "да",
    "және",
    "мен",
    "немесе",
    "and",
    "or",
    "nor",
];
/// Words that keep their hyphen when it falls at a line end (`кое-` + `что`).
const HYPHENATED_HEADS: [&str; 17] = [
    "кое",
    "кой",
    "кто",
    "что",
    "где",
    "когда",
    "как",
    "куда",
    "откуда",
    "зачем",
    "почему",
    "чей",
    "какой",
    "северо",
    "юго",
    "западно",
    "восточно",
];
/// Words that follow a hyphen of their own (`сол-ақ`, `екен-мыс`).
const HYPHENATED_TAILS: [&str; 6] = ["то", "нибудь", "либо", "таки", "ақ", "ау"];

enum Join {
    /// `спект-` + `р`: one word.
    Plain,
    /// `кое-` + `что`: the hyphen is part of the word, only the break goes.
    KeepHyphen,
}

/// Whether a hyphen between the words `left` and `right` is a line-end hyphenation.
fn decide(left: &str, right: &str) -> Option<Join> {
    let (first, last) = (right.chars().next()?, left.chars().next_back()?);
    let (left_len, right_len) = (left.chars().count(), right.chars().count());
    if left_len >= 2
        && right_len >= 2
        && left.chars().all(char::is_uppercase)
        && right.chars().all(char::is_uppercase)
    {
        return Some(Join::Plain);
    }
    if !first.is_lowercase() || !last.is_lowercase() {
        return None;
    }
    let (left_low, right_low) = (left.to_lowercase(), right.to_lowercase());
    if CONJUNCTIONS.contains(&right_low.as_str()) {
        return None;
    }
    if left_len == 1 {
        // `e-mail` is a word; `x-y` and `a- b` are formulas.
        return (right_len >= 2).then_some(Join::KeepHyphen);
    }
    if HYPHENATED_HEADS.contains(&left_low.as_str())
        || HYPHENATED_TAILS.contains(&right_low.as_str())
    {
        return Some(Join::KeepHyphen);
    }
    Some(Join::Plain)
}

/// The whitespace at the start of `s` and the rest.
fn split_blanks(s: &str) -> (&str, &str) {
    let rest = s.trim_start();
    (&s[..s.len() - rest.len()], rest)
}

fn letters_at_start(s: &str) -> &str {
    let end = s.find(|c| !is_letter(c)).unwrap_or(s.len());
    &s[..end]
}

fn letters_at_end(s: &str) -> &str {
    let start = s
        .char_indices()
        .rev()
        .find(|(_, c)| !is_letter(*c))
        .map_or(0, |(i, c)| i + c.len_utf8());
    &s[start..]
}

/// Removes soft hyphens and joins words split over a line end (`спект-` + newline + `р`, or
/// `спект- р`). Only a real break is mended: a word needs two letters before the hyphen,
/// formulas (`x-` + `y`), suspended hyphens (`электро- и магнитные`) and capitalised compounds
/// (`Алтын-` + `Орда`) stay, and a hyphen that belongs to the word (`кое-` + `что`,
/// `e-` + `mail`) is kept while the break goes. A soft hyphen joins only across a line break.
pub(super) fn join_words(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        let after = &rest[c.len_utf8()..];
        let (gap, tail) = split_blanks(after);
        let one_line = gap.matches('\n').count() <= 1;
        if c == SOFT_HYPHEN {
            let joins = out.chars().next_back().is_some_and(is_letter)
                && one_line
                && (gap.is_empty() || gap.contains('\n'))
                && tail.chars().next().is_some_and(is_letter);
            rest = if joins { tail } else { after };
        } else if is_hyphen(c) && !gap.is_empty() && one_line {
            let kept = out.trim_end_matches([' ', '\t']);
            // ` -` + newline is a split word; ` - ` inside a line is a dash.
            let join = if kept.len() < out.len() && !gap.contains('\n') {
                None
            } else {
                decide(letters_at_end(kept), letters_at_start(tail))
            };
            match join {
                Some(join) => {
                    out.truncate(kept.len());
                    if matches!(join, Join::KeepHyphen) {
                        out.push(c);
                    }
                    rest = tail;
                }
                None => {
                    out.push(c);
                    rest = after;
                }
            }
        } else {
            out.push(c);
            rest = after;
        }
    }
    out
}

/// The line as a candidate for a running header, footer or page number: its text with spaces
/// collapsed, or an empty key for a short bare number. Headings, list items, tables and quotes
/// are content; so is a long line or one without letters that is not a short bare number.
fn running_key(line: &str) -> Option<String> {
    let line = line.trim();
    if line.is_empty() || line.chars().count() >= MAX_RUNNING_CHARS {
        return None;
    }
    let bare = line.trim_matches(|c: char| "-\u{2013}\u{2014}.[]() ".contains(c));
    if !bare.is_empty()
        && bare.len() <= MAX_PAGE_NUMBER_DIGITS
        && bare.chars().all(|c| c.is_ascii_digit())
    {
        return Some(String::new());
    }
    // A header is a name, not a sentence, an answer or a formula.
    let sentence = line.ends_with(['.', ':', ';', ',', '?', '!']) || line.contains(['=', '+', ':']);
    if line.starts_with(['#', '|', '>', '-', '*', '+']) || sentence || !line.chars().any(is_letter)
    {
        return None;
    }
    Some(line.split_whitespace().collect::<Vec<_>>().join(" "))
}

/// The first and last `EDGE_LINES` non-empty lines of a page, outermost first, as line numbers
/// with their running-line keys. `None` for a section that is not a page.
type Edge = Vec<(usize, Option<String>)>;

fn edges(section: &str) -> Option<(Edge, Edge)> {
    if section.len() > MAX_PAGE_BYTES {
        return None;
    }
    let lines: Vec<(usize, &str)> = section
        .lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty())
        .collect();
    if lines.len() < MIN_PAGE_LINES {
        return None;
    }
    let key = |(i, l): &(usize, &str)| (*i, running_key(l));
    let top = lines.iter().take(EDGE_LINES).map(key).collect();
    let bottom = lines.iter().rev().take(EDGE_LINES).map(key).collect();
    Some((top, bottom))
}

/// Line numbers to drop from one side of a page: running lines from the outside in, stopping at
/// the first line that is not one, so a body line never goes just because it repeats.
fn outer_run<'a>(edge: &'a Edge, repeated: &'a HashSet<&str>) -> impl Iterator<Item = usize> + 'a {
    edge.iter()
        .take_while(|(_, key)| key.as_deref().is_some_and(|k| repeated.contains(k)))
        .map(|(i, _)| *i)
}

/// Removes running headers, footers and page numbers: lines at the top or bottom of a page (the
/// outermost two non-empty lines) that are the same on at least a third of the pages, and short
/// bare numbers there. Nothing in the middle of a page is touched, and sections that are long
/// chapters rather than pages are left as they are.
pub(super) fn drop_running_lines(sections: &mut [String]) {
    let pages: Vec<Option<(Edge, Edge)>> = sections.iter().map(|s| edges(s)).collect();
    let count = pages.iter().flatten().count();
    if count < MIN_SECTIONS {
        return;
    }
    let mut seen: HashMap<&str, usize> = HashMap::new();
    for (top, bottom) in pages.iter().flatten() {
        let keys: HashSet<&str> = top
            .iter()
            .chain(bottom)
            .filter_map(|(_, k)| k.as_deref())
            .collect();
        for key in keys {
            *seen.entry(key).or_default() += 1;
        }
    }
    let repeated: HashSet<&str> = seen
        .into_iter()
        .filter(|(_, n)| *n >= MIN_SECTIONS && *n * 3 >= count)
        .map(|(k, _)| k)
        .collect();
    for (section, page) in sections.iter_mut().zip(&pages) {
        let Some((top, bottom)) = page else { continue };
        let drop: HashSet<usize> = outer_run(top, &repeated)
            .chain(outer_run(bottom, &repeated))
            .collect();
        if drop.is_empty() {
            continue;
        }
        let kept: Vec<&str> = section
            .lines()
            .enumerate()
            .filter(|(i, _)| !drop.contains(i))
            .map(|(_, l)| l)
            .collect();
        *section = kept.join(
            "
",
        );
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
        // At the end of a word before a space, or with no letter on its left, nothing is fused.
        assert_eq!(join_words("слово\u{ad} дальше"), "слово дальше");
        assert_eq!(join_words("3\u{ad}\nслова"), "3\nслова");
        assert_eq!(join_words(" \u{ad}слово"), " слово");
    }

    #[test]
    fn line_end_hyphenation_is_joined() {
        for (text, joined) in [
            ("спект-\nр света", "спектр света"),
            ("спект- р света", "спектр света"),
            ("galvano-\r\n  plating", "galvanoplating"),
            ("қол-\nданылады", "қолданылады"),
            ("фотоэф -\nфект", "фотоэффект"),
            ("спект\u{2010}\nр", "спектр"),
            ("АЛ-\nМАТЫ", "АЛМАТЫ"),
        ] {
            assert_eq!(join_words(text), joined, "{text:?}");
        }
    }

    #[test]
    fn a_hyphen_that_belongs_to_the_word_is_kept() {
        for (text, joined) in [
            ("кое-\nчто", "кое-что"),
            ("кто-\nто", "кто-то"),
            ("северо-\nзапад", "северо-запад"),
            ("сол-\nақ", "сол-ақ"),
            (
                "сол-
ау",
                "сол-ау",
            ),
            (
                "кому-
то",
                "кому-то",
            ),
            (
                "тұр-
мыс",
                "тұрмыс",
            ),
            (
                "бол-
мыс",
                "болмыс",
            ),
            ("e-\nmail", "e-mail"),
        ] {
            assert_eq!(join_words(text), joined, "{text:?}");
        }
    }

    #[test]
    fn real_compounds_formulas_and_dashes_stay() {
        for text in [
            "Алтын-Орда",
            "северо-запад",
            "Алтын-\nОрда",
            "слово - слово",
            "- пункт списка\n- ещё",
            "конец-\n\nабзац",
            "x-1 y",
            "x-\ny",
            "a- b",
            "электро- и магнитные",
            "электро- или магнитные",
            "электр- және магнит",
            "электро-\nи магнитные",
            "x = 5-\n7",
            "-\nа",
        ] {
            assert_eq!(join_words(text), text, "{text:?}");
        }
    }

    /// A page of five body lines between two header lines and a footer.
    fn page(i: usize, header: &str, body: &[&str]) -> String {
        let n = i + 111;
        format!(
            "{header}\n{}\n{n}",
            body.iter()
                .map(|l| l.to_string())
                .chain([format!("Страница {}", "а".repeat(i))])
                .collect::<Vec<_>>()
                .join("\n")
        )
    }

    const BODY: [&str; 5] = [
        "Решение.",
        "Ответ: 12",
        "Задача 3",
        "x = 5",
        "Вопросы и задания",
    ];

    #[test]
    fn running_headers_and_page_numbers_at_the_edges_go() {
        let mut pages: Vec<String> = (0..4).map(|i| page(i, "Физика 8 сынып", &BODY)).collect();
        drop_running_lines(&mut pages);
        for (i, p) in pages.iter().enumerate() {
            assert!(
                !p.contains("Физика") && !p.contains(&(i + 111).to_string()),
                "{p}"
            );
            assert!(p.starts_with("Решение."), "{p}");
        }
    }

    #[test]
    fn body_lines_survive_even_when_they_repeat() {
        let mut body = BODY.to_vec();
        body.extend(["Есептер", "1991", "42"]);
        let mut pages: Vec<String> = (0..5).map(|i| page(i, "Физика 8 сынып", &body)).collect();
        let before = pages.clone();
        drop_running_lines(&mut pages);
        for (p, b) in pages.iter().zip(&before) {
            for line in &body {
                assert!(p.lines().any(|l| l == *line), "{line}: {p}");
            }
            assert_eq!(p.lines().count(), b.lines().count() - 2, "{p}");
        }
        // A bare number between the edges stays whatever its neighbours do.
        assert!(pages.iter().all(|p| p.contains("\n42\n")));
    }

    #[test]
    fn a_repeated_line_inside_the_edge_is_not_a_header_unless_the_edge_is() {
        // No header above it: the second line of every page stays.
        let mut pages: Vec<String> = (0..4)
            .map(|i| {
                format!(
                    "Тема {}
Вопросы и задания
а
б
в
г{i}
д
{}",
                    "а".repeat(i),
                    i + 20
                )
            })
            .collect();
        drop_running_lines(&mut pages);
        assert!(
            pages.iter().all(|p| p.contains("Вопросы и задания")),
            "{pages:?}"
        );
        // The page numbers on their own still go.
        assert!(pages.iter().all(|p| !p
            .lines()
            .last()
            .unwrap()
            .chars()
            .all(|c| c.is_ascii_digit())));
    }

    #[test]
    fn a_number_at_one_edge_is_not_a_page_number() {
        let page = |i: usize| format!("Тема {a}\nа\nб\nв\nг{i}\nд{i}\nе{i}", a = "а".repeat(i));
        let mut pages: Vec<String> = (0..4).map(page).collect();
        pages[0].push_str("\n(2)");
        let before = pages.clone();
        drop_running_lines(&mut pages);
        assert_eq!(pages, before);
        // Numbers on most pages are page numbers, the lone one included.
        for (i, p) in pages.iter_mut().enumerate() {
            p.push_str(&format!("\n{}", i + 20));
        }
        drop_running_lines(&mut pages);
        for (i, p) in pages.iter().enumerate() {
            assert!(p.ends_with(&format!("\nе{i}")), "{pages:?}");
        }
    }

    #[test]
    fn long_chapters_and_tiny_pages_are_left_alone() {
        let long = "слово ".repeat(5000);
        let mut chapters: Vec<String> = (0..4)
            .map(|i| format!("Шапка\n{long}\nа{i}\nб{i}\nв{i}\n7"))
            .collect();
        let before = chapters.clone();
        drop_running_lines(&mut chapters);
        assert_eq!(chapters, before);
        let mut tiny: Vec<String> = (0..4).map(|i| format!("Шапка\nтекст {i}\n1")).collect();
        let before = tiny.clone();
        drop_running_lines(&mut tiny);
        assert_eq!(tiny, before);
        let mut two: Vec<String> = (0..2).map(|i| page(i, "Шапка", &BODY)).collect();
        let before = two.clone();
        drop_running_lines(&mut two);
        assert_eq!(two, before);
    }
}
