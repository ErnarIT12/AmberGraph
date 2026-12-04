//! Cleanup of text extracted from books (PDF pages, EPUB chapters): words broken by
//! hyphenation and headers or footers repeated on every page, and the page numbers the imported
//! note keeps as marker lines. All steps lean towards leaving things alone: a missed join,
//! header or page number is a nuisance, a lost or fused word or a wrong page is corruption.
use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

/// Stands in the text of a chapter where a page starts, until `place_marks` writes the marker
/// lines. A noncharacter, so no book has one of its own; the steps below look past it.
pub(super) const MARK: char = '\u{fdd0}';
/// The largest number a marker may carry.
const MAX_PAGE: u32 = 999_999;
/// Fewer numbered pages in a row that agree on how they are numbered say nothing.
const MIN_AGREE: usize = 3;
/// So many that agree say it even when pages with other numbers stand between them.
const MIN_SCATTERED: usize = 3 * MIN_AGREE;
/// A stretch of pages numbered one way goes on past this many pages with other numbers.
const MAX_BRIDGED: usize = 2;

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

fn is_blank(c: char) -> bool {
    c == MARK || c.is_whitespace()
}

/// The whitespace and page marks at the start of `s`, and the rest.
fn split_blanks(s: &str) -> (&str, &str) {
    let rest = s.trim_start_matches(is_blank);
    (&s[..s.len() - rest.len()], rest)
}

fn marks(s: &str) -> impl Iterator<Item = char> + '_ {
    s.chars().filter(|&c| c == MARK)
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
        // Only a hyphen looks ahead: a long run of blanks is walked once.
        if c != SOFT_HYPHEN && !is_hyphen(c) {
            out.push(c);
            rest = after;
            continue;
        }
        let (gap, tail) = split_blanks(after);
        let one_line = gap.matches('\n').count() <= 1;
        if c == SOFT_HYPHEN {
            let joins = out.chars().next_back().is_some_and(is_letter)
                && one_line
                && (gap.is_empty() || gap.contains('\n'))
                && tail.chars().next().is_some_and(is_letter);
            rest = if joins {
                out.extend(marks(gap));
                tail
            } else {
                after
            };
        } else if gap.contains(char::is_whitespace) && one_line {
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
                    out.extend(marks(gap));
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

/// The digits `s` consists of, if they are few enough for a page number.
fn short_number(s: &str) -> Option<u32> {
    (s.len() <= MAX_PAGE_NUMBER_DIGITS && s.bytes().all(|b| b.is_ascii_digit()))
        .then(|| s.parse().ok())
        .flatten()
}

/// A short bare number alone on its line, whatever punctuation is around it: at the edge of
/// several pages such lines are noise.
fn bare_number(line: &str) -> Option<u32> {
    short_number(line.trim_matches(|c: char| is_blank(c) || "-\u{2013}\u{2014}.[]()".contains(c)))
}

/// A page number as pages print it: digits alone on the line, or between two equal marks
/// (`31`, `- 31 -`, `[31]`). `5.`, `(1)` and `-5` are exercises, answers and temperatures.
pub(super) fn edge_number(line: &str) -> Option<u32> {
    let line = line.trim_matches(is_blank);
    let mut chars = line.chars();
    let inner = match (chars.next(), chars.next_back()) {
        (Some('['), Some(']')) => chars.as_str(),
        (Some(a), Some(b)) if a == b && "-\u{2013}\u{2014}.|\u{b7}\u{2022}*~".contains(a) => {
            chars.as_str()
        }
        _ => line,
    };
    short_number(inner.trim_matches(is_blank)).filter(|&n| n > 0)
}

/// The line as a candidate for a running header, footer or page number: its text with spaces
/// collapsed, or an empty key for a short bare number. Headings, list items, tables and quotes
/// are content; so is a long line or one without letters that is not a short bare number.
fn running_key(line: &str) -> Option<String> {
    let line = line.replace(MARK, "");
    let line = line.trim();
    if line.is_empty() || line.chars().count() >= MAX_RUNNING_CHARS {
        return None;
    }
    if bare_number(line).is_some() {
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

/// The lines of a section that hold text, with their line numbers.
fn text_lines(section: &str) -> Vec<(usize, &str)> {
    section
        .lines()
        .enumerate()
        .filter(|(_, l)| !l.chars().all(is_blank))
        .collect()
}

fn edges(section: &str) -> Option<(Edge, Edge)> {
    if section.len() > MAX_PAGE_BYTES {
        return None;
    }
    let lines = text_lines(section);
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
        let kept: Vec<Cow<str>> = section
            .lines()
            .enumerate()
            .filter_map(|(i, l)| {
                if !drop.contains(&i) {
                    return Some(l.into());
                }
                // A page that starts on a dropped line still starts there.
                let left: String = marks(l).collect();
                (!left.is_empty()).then(|| left.into())
            })
            .collect();
        *section = kept.join(
            "
",
        );
    }
}

// ---- page numbers ------------------------------------------------------------------------

/// The line an imported note has where a page starts.
pub(super) fn marker(page: u32) -> String {
    format!("<!-- page {page} -->")
}

/// The label of a marker line: a comment `<!-- page … -->` alone on its line. A label that is
/// not a page number (a hand edit) still marks a page, an unknown one.
pub(super) fn marker_label(line: &str) -> Option<&str> {
    let label = line
        .trim()
        .strip_prefix("<!-- page ")?
        .strip_suffix(" -->")?;
    (!label.is_empty() && !label.contains(char::is_whitespace)).then_some(label)
}

/// A page number as a marker may carry it: decimal digits only, so no `iv` and no `A-1`.
pub(super) fn page_number(label: &str) -> Option<u32> {
    let label = label.trim();
    label
        .bytes()
        .all(|b| b.is_ascii_digit())
        .then(|| label.parse().ok())
        .flatten()
        .filter(|n| (1..=MAX_PAGE).contains(n))
}

/// The text of a book with any line of its own that reads like a marker set off by a
/// backslash, so that only the markers the import writes are ever read.
pub(super) fn escape_markers(text: &str) -> Cow<'_, str> {
    if !text.contains("<!-- page ") {
        return text.into();
    }
    text.split_inclusive('\n')
        .map(|line| match marker_label(line) {
            Some(_) => Cow::Owned(line.replacen('<', "\\<", 1)),
            None => line.into(),
        })
        .collect::<String>()
        .into()
}

/// The page numbers at the edges of a page: its printed one is among them, if the text has
/// it. Take them before the running lines go.
pub(super) fn edge_numbers(section: &str) -> Vec<u32> {
    if section.len() > MAX_PAGE_BYTES {
        return Vec::new();
    }
    let lines = text_lines(section);
    lines
        .iter()
        .enumerate()
        .filter(|(at, _)| *at < EDGE_LINES || at + EDGE_LINES >= lines.len())
        .filter_map(|(_, (_, line))| edge_number(line))
        .collect()
}

/// A page with numbers at its edges: its place in the file, and the offsets those numbers
/// would mean between the printed number of a page and the file's own.
type Numbered = (usize, HashSet<i64>);

/// What is known of the offset of one page.
#[derive(Clone, Copy, PartialEq)]
enum Claim {
    Open,
    Offset(i64),
    Disputed,
}

/// The stretches of pages numbered one way, as first page, last page and offset. A stretch has
/// `MIN_AGREE` numbered pages that follow each other and share an offset, or `MIN_SCATTERED` with
/// other numbers between them; pages without a number and up to `MAX_BRIDGED` pages with other
/// ones do not end it.
fn stretches(numbered: &[Numbered]) -> Vec<(usize, usize, i64)> {
    // Per offset: the numbered pages that have it, by their place among the numbered.
    let mut seen: HashMap<i64, Vec<usize>> = HashMap::new();
    for (at, (_, offsets)) in numbered.iter().enumerate() {
        for &offset in offsets {
            seen.entry(offset).or_default().push(at);
        }
    }
    let mut found = Vec::new();
    for (offset, places) in seen {
        for run in places.chunk_by(|a, b| b - a <= MAX_BRIDGED + 1) {
            let in_a_row = run
                .windows(MIN_AGREE)
                .any(|w| w[MIN_AGREE - 1] - w[0] == MIN_AGREE - 1);
            if in_a_row || run.len() >= MIN_SCATTERED {
                found.push((numbered[run[0]].0, numbered[run[run.len() - 1]].0, offset));
            }
        }
    }
    found
}

/// The offset of each page by the stretches `found` (at least one). Pages two stretches claim
/// are disputed. Pages between stretches take the offset both sides have, and are disputed when
/// the sides differ; after the last it goes on. Before the first it does too, unless those pages
/// show numbers of their own or the first part of the book is in another file: its covers would
/// get pages of that part.
fn claims(found: &[(usize, usize, i64)], edges: &[Vec<u32>]) -> Vec<Claim> {
    let length = edges.len();
    let mut claims = vec![Claim::Open; length];
    for &(first, last, offset) in found {
        for claim in &mut claims[first..=last] {
            *claim = match *claim {
                Claim::Open => Claim::Offset(offset),
                same if same == Claim::Offset(offset) => same,
                _ => Claim::Disputed,
            };
        }
    }
    let mut at = 0;
    while at < length {
        if claims[at] != Claim::Open {
            at += 1;
            continue;
        }
        let open = claims[at..].iter().position(|&c| c != Claim::Open);
        let end = open.map_or(length, |n| at + n);
        let filled = match (at.checked_sub(1).map(|i| claims[i]), claims.get(end)) {
            (Some(before), Some(&after)) if before == after => before,
            (Some(only), None) => only,
            (None, Some(&Claim::Offset(offset)))
                if offset <= 0 && !edges[..end].iter().flatten().any(|&n| n as usize <= length) =>
            {
                Claim::Offset(offset)
            }
            _ => Claim::Disputed,
        };
        claims[at..end].fill(filled);
        at = end;
    }
    claims
}

/// Whether the numbers of a book without a stretch say that its pages are not numbered as the
/// file's are: an offset on two pages and a fifth of the numbered ones, numbers that mostly rise
/// from one numbered page to the next other than as the file counts, or another number on the
/// only numbered page of a few.
fn speaks_against(edges: &[Vec<u32>], numbered: &[Numbered]) -> bool {
    let mut others: HashMap<i64, usize> = HashMap::new();
    for &offset in numbered.iter().flat_map(|(_, offsets)| offsets) {
        if offset != 0 {
            *others.entry(offset).or_default() += 1;
        }
    }
    // A number on several pages (the school year in the header) is not the page's.
    let mut shown: HashMap<u32, usize> = HashMap::new();
    for &n in edges
        .iter()
        .flat_map(|page| page.iter().collect::<HashSet<_>>())
    {
        *shown.entry(n).or_default() += 1;
    }
    let first = |at: usize| edges[at].iter().filter(|n| shown[n] == 1).min();
    let rising = numbered.windows(2).filter(|pair| {
        let own = pair.iter().all(|(_, offsets)| offsets.contains(&0));
        !own && matches!((first(pair[0].0), first(pair[1].0)), (Some(a), Some(b)) if a < b)
    });
    others.values().any(|&n| n >= 2 && 5 * n >= numbered.len())
        || 2 * rising.count() > numbered.len().saturating_sub(1)
        || matches!(numbered, [(_, offsets)] if !offsets.contains(&0) && edges.len() <= 5)
}

/// The printed number of each page of a file, from the numbers at the pages' edges (`edges`,
/// one list per page). Each stretch of pages numbered one way says the numbers of its pages; a
/// book without one keeps the file's own numbers unless something speaks against them. A page
/// has none where the evidence is disputed or its number would be below 1. `None` when no page
/// can be known: the numbers speak against the file's, or run backwards.
pub(super) fn printed_pages(edges: &[Vec<u32>]) -> Option<Vec<Option<u32>>> {
    let numbered: Vec<Numbered> = edges
        .iter()
        .enumerate()
        .filter(|(_, numbers)| !numbers.is_empty())
        .map(|(at, numbers)| {
            let own = at as i64 + 1;
            (at, numbers.iter().map(|&n| i64::from(n) - own).collect())
        })
        .collect();
    let found = stretches(&numbered);
    let claims = if !found.is_empty() {
        claims(&found, edges)
    } else if speaks_against(edges, &numbered) {
        return None;
    } else {
        vec![Claim::Offset(0); edges.len()]
    };
    let mut last = 0;
    claims
        .into_iter()
        .zip(1i64..)
        .map(|(claim, own)| {
            let Claim::Offset(offset) = claim else {
                return Some(None);
            };
            let page = u32::try_from(own + offset)
                .ok()
                .filter(|n| (1..=MAX_PAGE).contains(n));
            if let Some(n) = page {
                if n <= last {
                    return None;
                }
                last = n;
            }
            Some(page)
        })
        .collect()
}

/// The pages to write for the page breaks of a book, in reading order. A number repeated at
/// once is written once; numbers that run backwards contradict each other, so then none is.
pub(super) fn ordered_pages(mut pages: Vec<Option<u32>>) -> Vec<Option<u32>> {
    let mut last = 0;
    let mut backwards = false;
    for page in &mut pages {
        if let Some(n) = *page {
            backwards |= n < last;
            if n == last {
                *page = None;
            }
            last = n;
        }
    }
    if backwards {
        pages.fill(None);
    }
    pages
}

/// Whether `s` holds nothing but the start of a heading, list item or quote.
fn is_block_prefix(s: &str) -> bool {
    let s = s.trim();
    s.is_empty()
        || matches!(s, "-" | ">")
        || s.chars().all(|c| c == '#')
        || s.strip_suffix('.')
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

fn push_line(out: &mut String, line: &str) {
    out.push_str(line);
    out.push('\n');
}

/// Writes the page breaks marked in `text` as marker lines: the k-th `MARK` starts page
/// `pages[k]`, and a mark with no page only goes. A marker stands before the text of its page:
/// a page that starts inside a paragraph splits the line, after the word it falls in if it
/// falls in one; headings and table rows are not split. Nothing else changes, and the text
/// reads as it did once the marker lines are left out.
pub(super) fn place_marks(text: &str, pages: &[Option<u32>]) -> String {
    let mut pages = pages.iter().copied();
    let mut out = String::with_capacity(text.len());
    // A line of marks goes, and the blank lines after it with it.
    let mut after_marks = false;
    for line in text.split('\n') {
        if !line.contains(MARK) {
            if !(after_marks && line.trim().is_empty()) {
                after_marks = false;
                push_line(&mut out, &escape_markers(line));
            }
            continue;
        }
        let bare = line.replace(MARK, "");
        // Only a line without text goes: `1.` or `-` alone is text of the book.
        after_marks = bare.trim().is_empty();
        if after_marks {
            for page in marks(line).filter_map(|_| pages.next().flatten()) {
                push_line(&mut out, &marker(page));
            }
            continue;
        }
        let whole = bare.starts_with('#') || bare.contains(" | ");
        let mut head = String::new();
        // Pages that start inside the word being read.
        let mut waiting = Vec::new();
        let mut marked = false;
        for c in line.chars() {
            if c == MARK {
                marked = true;
                let Some(page) = pages.next().flatten() else {
                    continue;
                };
                if whole || is_block_prefix(&head) {
                    push_line(&mut out, &marker(page));
                    continue;
                }
                waiting.push(page);
                if !head.ends_with(' ') {
                    continue;
                }
            } else if c != ' ' || waiting.is_empty() {
                if !(c == ' ' && marked && head.is_empty()) {
                    head.push(c);
                }
                continue;
            }
            push_line(&mut out, &escape_markers(head.trim_end()));
            head.clear();
            for page in waiting.drain(..) {
                push_line(&mut out, &marker(page));
            }
        }
        if !head.trim().is_empty() {
            push_line(&mut out, &escape_markers(head.trim_end()));
        }
        for page in waiting {
            push_line(&mut out, &marker(page));
        }
    }
    out.truncate(out.trim_end().len());
    out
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

    /// Edge numbers of `pages` physical pages: `numbered` says which a page shows.
    fn edges(pages: usize, numbered: impl Fn(usize) -> Vec<u32>) -> Vec<Vec<u32>> {
        (1..=pages).map(numbered).collect()
    }

    fn printed(edges: &[Vec<u32>]) -> Vec<u32> {
        // 0 stands for a page without a number.
        let pages = printed_pages(edges).expect("no contradiction");
        pages.into_iter().map(|p| p.unwrap_or(0)).collect()
    }

    #[test]
    fn a_stretch_of_agreeing_pages_numbers_its_pages_and_those_around_it() {
        // Two covers, then numbers from 1; pages 4 and 7 show none, page 6 an exercise number
        // beside its own, and a year stands at an edge of page 8.
        let found = edges(10, |p| match p {
            1 | 2 | 4 | 7 => vec![],
            6 => vec![17, 4],
            _ => vec![p as u32 - 2],
        });
        assert_eq!(printed(&found), [0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
        // A part of a book numbered from 120.
        let found = edges(4, |p| vec![p as u32 + 119]);
        assert_eq!(printed(&found), [120, 121, 122, 123]);
        // Odd pages only; up to two pages with other numbers do not end a stretch.
        let odd = edges(9, |p| if p % 2 == 1 { vec![p as u32] } else { vec![] });
        assert_eq!(printed(&odd), (1..=9).collect::<Vec<_>>());
        let inset = edges(30, |p| {
            vec![if (10..13).contains(&p) { 1 } else { p as u32 }]
        });
        assert_eq!(printed(&inset), (1..=30).collect::<Vec<_>>());
        // Odd pages with their number, even ones with that of the chapter.
        let chapter = edges(20, |p| vec![if p % 2 == 1 { p as u32 + 2 } else { 9 }]);
        assert_eq!(printed(&chapter)[2..], (5..=22).collect::<Vec<_>>());
    }

    #[test]
    fn plates_and_missing_pages_move_the_numbers_from_there_on() {
        // Twenty numbered pages, two plates without numbers, then 21 to 24.
        let plates = edges(26, |p| match p {
            1..=20 => vec![p as u32],
            21 | 22 => vec![],
            _ => vec![p as u32 - 2],
        });
        let mut expected: Vec<u32> = (1..=20).collect();
        expected.extend([0, 0, 21, 22, 23, 24]);
        assert_eq!(printed(&plates), expected);
        // Pages missing from the scan: the numbers jump and go on.
        let jump = edges(12, |p| vec![if p > 6 { p as u32 + 40 } else { p as u32 }]);
        assert_eq!(printed(&jump), [1, 2, 3, 4, 5, 6, 47, 48, 49, 50, 51, 52]);
        // Two stretches that claim the same pages leave those without a number.
        let both = edges(10, |p| match p {
            1..=3 => vec![p as u32],
            4..=6 => vec![p as u32, p as u32 + 100],
            _ => vec![p as u32 + 100],
        });
        assert_eq!(printed(&both), [1, 2, 3, 0, 0, 0, 107, 108, 109, 110]);
        // The covers of a second volume are not pages of the first, and plates after numbered
        // pages are not those pages; a year on the cover changes nothing.
        let second = edges(6, |p| if p > 2 { vec![p as u32 + 117] } else { vec![] });
        assert_eq!(printed(&second), [0, 0, 120, 121, 122, 123]);
        let early = edges(8, |p| match p {
            3 | 4 => vec![],
            _ => vec![if p < 3 { p as u32 } else { p as u32 - 2 }],
        });
        assert_eq!(printed(&early), [0, 0, 0, 0, 3, 4, 5, 6]);
        let cover = edges(6, |p| match p {
            1 => vec![2019],
            2 | 3 => vec![],
            _ => vec![p as u32],
        });
        assert_eq!(printed(&cover), [1, 2, 3, 4, 5, 6]);
        // No number below 1 is written before the first stretch.
        let late = edges(6, |p| if p > 3 { vec![p as u32 - 3] } else { vec![] });
        assert_eq!(printed(&late), [0, 0, 0, 1, 2, 3]);
    }

    #[test]
    fn without_a_stretch_the_files_numbers_stand_unless_the_pages_say_otherwise() {
        for found in [
            edges(5, |_| vec![]),
            edges(2, |p| vec![p as u32]),
            // Exercise numbers and a number printed on every page say nothing.
            edges(8, |p| vec![[90, 11, 41, 4, 29, 3, 8, 2][p - 1]]),
            edges(8, |_| vec![5]),
        ] {
            let all: Vec<u32> = (1..=found.len() as u32).collect();
            assert_eq!(printed(&found), all, "{found:?}");
        }
        let numbers = |list: &[u32]| edges(list.len(), |p| vec![list[p - 1]]);
        for found in [
            vec![vec![45], vec![46]],
            vec![vec![], vec![], vec![], vec![11], vec![12]],
            numbers(&[120, 9, 122, 9, 124, 9]),
            // Two pages on a scanned sheet, also with the school year in the header.
            numbers(&[2, 4, 6, 8]),
            [10, 12, 14, 16].map(|n| vec![9, n]).to_vec(),
            // A page or a few out of a book.
            vec![vec![45]],
            vec![vec![], vec![], vec![120]],
        ] {
            assert_eq!(printed_pages(&found), None, "{found:?}");
        }
    }

    #[test]
    fn numbers_that_run_backwards_give_no_pages() {
        let chapters = edges(16, |p| vec![(p as u32 - 1) % 4 + 1]);
        assert_eq!(printed_pages(&chapters), None);
        let appendix = edges(30, |p| vec![if p > 22 { p as u32 - 22 } else { p as u32 }]);
        assert_eq!(printed_pages(&appendix), None);
    }

    #[test]
    fn only_a_number_alone_or_between_equal_marks_is_a_page_number() {
        for line in [
            "31",
            " - 31 - ",
            "[31]",
            "\u{2014} 31 \u{2014}",
            "|31|",
            "\u{2022}31\u{2022}",
        ] {
            assert_eq!(edge_number(line), Some(31), "{line}");
        }
        for line in [
            "5.",
            "(1)",
            "-5",
            "5-",
            "[5",
            "- 5 \u{2014}",
            "1991",
            "0",
            "§ 4",
            "[]",
            "-",
        ] {
            assert_eq!(edge_number(line), None, "{line}");
        }
        assert_eq!(edge_numbers("1991\nа\nб\nв\n§ 4\n12\n- 31 -"), [12, 31]);
        assert_eq!(edge_numbers("а\nб\n5\nв\nг"), Vec::<u32>::new());
        // A running line may still be dropped on the looser reading.
        assert_eq!(running_key("5."), Some(String::new()));
    }

    /// A seeded stream of numbers, so that a failing book can be built again.
    struct Dice(u64);

    impl Dice {
        fn below(&mut self, n: u32) -> u32 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 % u64::from(n)) as u32
        }
    }

    /// A number from an exercise or a table. One that happens to continue the page numbering
    /// near it cannot be told from a page number, so none is made.
    fn stray(dice: &mut Dice, near: u32) -> u32 {
        loop {
            let n = 1 + dice.below(999);
            if n.abs_diff(near) > 8 {
                return n;
            }
        }
    }

    /// What a page of a made-up book shows at its edges, and the number it really has.
    type Leaf = (Vec<u32>, Option<u32>);

    /// A volume: covers, then pages numbered from `first`, with plates between its parts, maybe
    /// only odd numbers printed, and exercise numbers at some edges. Each part opens with six
    /// pages that show nothing but their own numbers.
    fn volume(dice: &mut Dice, first: u32, book: &mut Vec<Leaf>) {
        let covers = dice.below(5);
        for left in (1..=covers).rev() {
            book.push((vec![], first.checked_sub(left).filter(|&n| n > 0)));
        }
        let odd_only = dice.below(3) == 0;
        let mut number = first;
        for part in 0..1 + dice.below(3) {
            if part > 0 {
                for _ in 0..1 + dice.below(3) {
                    let exercise = (dice.below(3) == 0).then(|| stray(dice, number));
                    book.push((exercise.into_iter().collect(), None));
                }
            }
            for at in 0..8 + dice.below(30) {
                let opening = at < 6;
                let mut shown = Vec::new();
                if (!odd_only || number % 2 == 1) && (opening || dice.below(10) < 7) {
                    shown.push(number);
                }
                if !opening && dice.below(4) == 0 {
                    shown.push(stray(dice, number));
                }
                book.push((shown, Some(number)));
                number += 1;
            }
        }
    }

    #[test]
    fn a_written_page_number_is_never_wrong() {
        let (mut written, mut pages) = (0, 0);
        for seed in 1..=3000u64 {
            let mut dice = Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15));
            let mut book = Vec::new();
            // Half of the books are a second volume, numbered on from the first.
            let first = if dice.below(2) == 0 {
                1
            } else {
                100 + dice.below(200)
            };
            volume(&mut dice, first, &mut book);
            // Some files hold a second volume too, which starts over.
            let two = dice.below(5) == 0;
            if two {
                volume(&mut dice, 1, &mut book);
            }
            let edges: Vec<Vec<u32>> = book.iter().map(|leaf| leaf.0.clone()).collect();
            let found = printed_pages(&edges);
            let Some(found) = found else {
                continue;
            };
            for (at, (page, leaf)) in found.iter().zip(&book).enumerate() {
                assert!(
                    page.is_none() || *page == leaf.1,
                    "seed {seed}, page {at}: {page:?} for {:?} in {edges:?}",
                    leaf.1
                );
            }
            if !two {
                written += found.iter().flatten().count();
                pages += book.iter().filter(|leaf| leaf.1.is_some()).count();
            }
        }
        // Not by writing nothing: nearly every page of a single volume gets its number.
        assert!(10 * written > 9 * pages, "{written} of {pages}");
    }

    #[test]
    fn page_breaks_are_kept_only_while_their_numbers_run_forwards() {
        let pages = |p: &[u32]| p.iter().map(|&n| (n > 0).then_some(n)).collect::<Vec<_>>();
        assert_eq!(
            ordered_pages(pages(&[1, 2, 2, 0, 5])),
            pages(&[1, 2, 0, 0, 5])
        );
        assert_eq!(ordered_pages(pages(&[7, 8, 3, 9])), pages(&[0, 0, 0, 0]));
    }

    #[test]
    fn marker_lines_are_told_from_text_that_looks_alike() {
        assert_eq!(marker_label(&format!("  {}\r\n", marker(45))), Some("45"));
        for line in [
            "<!-- page -->",
            "<!-- page break here -->",
            "see <!-- page 4 -->",
            "<!--page 4-->",
        ] {
            assert_eq!(marker_label(line), None, "{line}");
        }
        assert_eq!(page_number("999999"), Some(999_999));
        for label in ["0", "1000000", "99999999999", "iv", "A-1", "+4", ""] {
            assert_eq!(page_number(label), None, "{label}");
        }
        let book = "a\n<!-- page 4 -->\nb <!-- page 5 -->";
        let escaped = escape_markers(book);
        assert_eq!(escaped, "a\n\\<!-- page 4 -->\nb <!-- page 5 -->");
        assert!(escaped.lines().all(|l| marker_label(l).is_none()));
    }

    #[test]
    fn page_marks_become_lines_and_leave_the_text_as_it_was() {
        let text = "⸬Начало.\n\n⸬\n\nСлово ⸬дальше и спект⸬р света.\n\n# ⸬Глава\n\n- ⸬пункт\n\n# Часть ⸬вторая\n\nКонец ⸬"
            .replace('⸬', &MARK.to_string());
        let pages: Vec<Option<u32>> = (1..=8).map(Some).collect();
        assert_eq!(
            place_marks(&text, &pages),
            "<!-- page 1 -->\nНачало.\n\n<!-- page 2 -->\nСлово\n<!-- page 3 -->\nдальше и спектр\n<!-- page 4 -->\nсвета.\n\n<!-- page 5 -->\n# Глава\n\n<!-- page 6 -->\n- пункт\n\n<!-- page 7 -->\n# Часть вторая\n\nКонец\n<!-- page 8 -->"
        );
        assert_eq!(
            place_marks(&text, &[None; 8]),
            "Начало.\n\nСлово дальше и спектр света.\n\n# Глава\n\n- пункт\n\n# Часть вторая\n\nКонец"
        );
    }

    #[test]
    fn a_page_that_starts_with_what_looks_like_a_list_keeps_its_line() {
        for line in ["1.", "-", ">", "###", "12"] {
            let text = format!("{MARK}{line}\nСлово.");
            assert_eq!(
                place_marks(&text, &[Some(3)]),
                format!("<!-- page 3 -->\n{line}\nСлово."),
            );
        }
    }

    #[test]
    fn cleanup_looks_past_page_marks_and_keeps_them() {
        let marked = |s: &str| s.replace('⸬', &MARK.to_string());
        assert_eq!(
            join_words(&marked("спект- ⸬р света")),
            marked("спект⸬р света")
        );
        assert_eq!(
            join_words(&marked("кине\u{ad}\n⸬тика")),
            marked("кине⸬тика")
        );
        assert_eq!(join_words(&marked("x-⸬y")), marked("x-⸬y"));
        let mut pages: Vec<String> = (0..4)
            .map(|i| marked(&format!("⸬\n⸬Физика 8\nа{i}\nб\nв\nг{i}\n1{i}⸬")))
            .collect();
        drop_running_lines(&mut pages);
        for (i, page) in pages.iter().enumerate() {
            assert_eq!(page, &marked(&format!("⸬\n⸬\nа{i}\nб\nв\nг{i}\n⸬")), "{i}");
        }
    }
}
