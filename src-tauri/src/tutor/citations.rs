//! Which passages an answer cites: the `[n]` and `[n, m]` that the app shows as chips. The app
//! reads Markdown with `parseMarkdown.ts`, where code and maths hold none, and this follows
//! it. `citation_cases.json` holds the cases that both are tested with.

use std::collections::BTreeSet;

/// Lines a display formula may take to close, as in the app.
const MAX_MATH_LINES: usize = 200;

/// The numbers from 1 to `sources` that the answer cites.
pub(super) fn cited_numbers(answer: &str, sources: usize) -> BTreeSet<u32> {
    let mut cited = BTreeSet::new();
    scan(&prose(answer), &mut cited);
    cited.retain(|&n| (1..=sources).contains(&(n as usize)));
    cited
}

/// Whitespace as the app's patterns see it: JavaScript counts a byte-order mark, not NEL.
fn space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

/// The answer without its fenced code blocks and display formulas.
fn prose(answer: &str) -> String {
    let answer = answer.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<&str> = answer.split('\n').collect();
    let mut out = String::new();
    let mut at = 0;
    while let Some(&line) = lines.get(at) {
        if let Some(fence) = fence(line) {
            // The block runs to a line that starts with the same fence, or to the end.
            at += 1;
            while lines
                .get(at)
                .is_some_and(|next| !next.trim_start_matches(space).starts_with(fence))
            {
                at += 1;
            }
        } else if let Some((end, rest)) = display_math(&lines, at) {
            out.push_str(rest);
            at = end;
        } else {
            out.push_str(line);
        }
        out.push('\n');
        at += 1;
    }
    out
}

/// The fence of a line that opens a code block: three backticks or tildes after at most three
/// spaces.
fn fence(line: &str) -> Option<&'static str> {
    let indent = line.chars().take_while(|&c| space(c)).count();
    let body = line.trim_start_matches(space);
    ["```", "~~~"]
        .into_iter()
        .find(|marker| indent <= 3 && body.starts_with(marker))
}

/// A `$$…$$` or `\[…\]` formula that starts `lines[at]`: the line it closes on, and the text
/// after it. `None` when it is none: never closed, empty, or followed by prose on its first
/// line (the app reads that one inline).
fn display_math<'a>(lines: &[&'a str], at: usize) -> Option<(usize, &'a str)> {
    let first = lines[at].trim_start_matches(space);
    let (mut body, close) = first
        .strip_prefix("$$")
        .map(|body| (body, "$$"))
        .or_else(|| first.strip_prefix("\\[").map(|body| (body, "\\]")))?;
    let mut empty = true;
    for (end, &line) in lines.iter().enumerate().skip(at).take(MAX_MATH_LINES) {
        if end > at {
            body = line;
        }
        let Some(found) = body.find(close) else {
            empty &= body.trim_matches(space).is_empty();
            continue;
        };
        empty &= body[..found].trim_matches(space).is_empty();
        let rest = body[found + close.len()..].trim_matches(space);
        return (!empty && (end > at || rest.is_empty())).then_some((end, rest));
    }
    None
}

/// Walks the text as the app's inline pattern does: code and maths are skipped whole, a bold
/// run is read on its own, and the numbers of every citation outside them are collected.
fn scan(text: &str, cited: &mut BTreeSet<u32>) {
    let mut at = 0;
    while let Some(c) = text[at..].chars().next() {
        let rest = &text[at..];
        let taken = match c {
            // An escaped dollar opens nothing.
            '\\' if rest.starts_with("\\$") => Some(2),
            '\\' if rest.starts_with("\\(") => formula(rest, "\\)"),
            '\\' if rest.starts_with("\\[") => formula(rest, "\\]"),
            '`' => code(rest),
            '$' if rest.starts_with("$$") => formula(rest, "$$"),
            '$' => dollar(rest, text[..at].chars().next_back()),
            '*' => bold(rest).map(|inside| {
                scan(inside, cited);
                4 + inside.len()
            }),
            '[' => citation(rest, cited),
            _ => None,
        };
        at += taken.unwrap_or(c.len_utf8());
    }
}

/// The length of `` `code` ``: a backtick each side, something between, on one line.
fn code(rest: &str) -> Option<usize> {
    let end = rest[1..].find(['`', '\n'])?;
    (end > 0 && rest[1 + end..].starts_with('`')).then_some(end + 2)
}

/// The length of a formula that the two bytes at the start open and `close` ends on the same
/// line, with something between.
fn formula(rest: &str, close: &str) -> Option<usize> {
    let line = rest[2..].split('\n').next()?;
    let first = line.chars().next()?.len_utf8();
    Some(2 + first + line[first..].find(close)? + close.len())
}

/// The length of a `$x$` formula. As in the app, prices stay text: the opener is not after a
/// digit nor before a space or `$`; the closer, the first bare `$` on the line, is not after a
/// space or `\`, nor before a digit.
fn dollar(rest: &str, before: Option<char>) -> Option<usize> {
    let next = rest[1..].chars().next()?;
    if before.is_some_and(|c| c.is_ascii_digit()) || space(next) || next == '$' {
        return None;
    }
    let mut chars = rest.char_indices().skip(1);
    while let Some((at, c)) = chars.next() {
        match c {
            '\n' => return None,
            // A backslash takes the next character with it, but not a line end.
            '\\' => {
                chars.next().filter(|&(_, c)| c != '\n')?;
            }
            '$' => {
                let closes = !rest[..at].ends_with(|c: char| space(c) || c == '\\')
                    && !rest[at + 1..].starts_with(|c: char| c.is_ascii_digit());
                return closes.then_some(at + 1);
            }
            _ => {}
        }
    }
    None
}

/// The text of a `**bold**` run at the start of `rest`. The app reads it on its own, so a lone
/// `$` or backtick inside cannot pair with one outside.
fn bold(rest: &str) -> Option<&str> {
    let line = rest.strip_prefix("**")?.split('\n').next()?;
    if line.chars().next().is_none_or(space) {
        return None;
    }
    line.char_indices()
        .skip(1)
        .find(|&(at, _)| line[at..].starts_with("**") && !line[..at].ends_with(space))
        .map(|(at, _)| &line[..at])
}

/// The length of `[n]` or `[n, m]`, after adding its numbers to `cited`: numbers of one to
/// three digits with commas between, and no space right inside the brackets.
fn citation(rest: &str, cited: &mut BTreeSet<u32>) -> Option<usize> {
    let end = 1 + rest[1..].find(['[', ']'])?;
    let group = &rest[1..end];
    if !rest[end..].starts_with(']') || group.starts_with(space) || group.ends_with(space) {
        return None;
    }
    let numbers = group.split(',').map(|part| part.trim_matches(space));
    let digits = |n: &str| (1..=3).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit());
    if !numbers.clone().all(digits) {
        return None;
    }
    cited.extend(numbers.filter_map(|n| n.parse::<u32>().ok()));
    Some(end + 1)
}
