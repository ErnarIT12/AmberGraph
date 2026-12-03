//! Which passages an answer cites: the `[n]` and `[n, m]` that the app shows as chips. The app
//! reads Markdown with `parseMarkdown.ts`, where code and maths hold none, and this follows
//! it. `citation_cases.json` holds the cases that both are tested with.

use std::collections::BTreeSet;

/// Lines a display formula may take to close, as in the app.
const MAX_MATH_LINES: usize = 200;

/// The numbers from 1 to `sources` that the answer cites.
pub(super) fn cited_numbers(answer: &str, sources: usize) -> BTreeSet<u32> {
    let mut cited = BTreeSet::new();
    visit_citations(answer, |group| {
        cited.extend(
            numbers(group)
                .map(|(_, n)| n)
                .filter(|&n| (1..=sources).contains(&(n as usize))),
        );
    });
    cited
}

/// Preserve the original Markdown, including its line endings. Only visible citation groups
/// with an out-of-range source need editing.
pub(super) fn keep_real_cites(markdown: &str, sources: u32) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut last = 0;
    visit_citations(markdown, |group| {
        let valid = |n: u32| (1..=sources).contains(&n);
        if numbers(group).all(|(_, n)| valid(n)) {
            return;
        }
        let at = group.as_ptr() as usize - markdown.as_ptr() as usize;
        out.push_str(&markdown[last..at]);
        let mut kept = numbers(group).filter_map(|(digits, n)| valid(n).then_some(digits));
        if let Some(first) = kept.next() {
            out.push('[');
            out.push_str(first);
            for digits in kept {
                out.push_str(", ");
                out.push_str(digits);
            }
            out.push(']');
        }
        last = at + group.len();
    });
    out.push_str(&markdown[last..]);
    out
}

fn numbers(group: &str) -> impl Iterator<Item = (&str, u32)> {
    group[1..group.len() - 1].split(',').map(|s| {
        let digits = s.trim_matches(space);
        (digits, digits.parse().expect("validated citation number"))
    })
}

/// Whitespace as the app's patterns see it: JavaScript counts a byte-order mark, not NEL.
fn space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

/// Each inline scan receives a slice of the original Markdown so a caller can edit that span.
fn visit_citations<'a>(answer: &'a str, mut visit: impl FnMut(&'a str)) {
    let mut lines = Vec::new();
    let mut rest = answer;
    while let Some(end) = rest.find(['\r', '\n']) {
        lines.push(&rest[..end]);
        rest = &rest[end..];
        rest = rest.strip_prefix("\r\n").unwrap_or(&rest[1..]);
    }
    lines.push(rest);
    let offset = |line: &str| line.as_ptr() as usize - answer.as_ptr() as usize;
    let mut start = 0;
    let mut at = 0;
    while let Some(&line) = lines.get(at) {
        let end = if let Some(marker) = fence(line) {
            lines[at + 1..]
                .iter()
                .position(|next| next.trim_start_matches(space).starts_with(marker))
                .map_or(lines.len() - 1, |n| at + 1 + n)
        } else if let Some((end, trailing)) = display_math(&lines, at) {
            scan(&answer[start..offset(line)], &mut visit);
            start = offset(trailing);
            at = end + 1;
            continue;
        } else if let Some(cols) = lines
            .get(at + 1)
            .and_then(|align| table_columns(line, align))
        {
            scan(&answer[start..offset(line)], &mut visit);
            let mut end = at + 1;
            let mut read_row = |row| {
                for cell in cells(row).into_iter().take(cols.min(50)) {
                    scan(cell.trim_matches(space), &mut visit);
                }
            };
            read_row(line);
            while lines.get(end + 1).is_some_and(|row| row.contains('|')) {
                end += 1;
                if end - at <= 501 {
                    read_row(lines[end]);
                }
            }
            start = lines.get(end + 1).map_or(answer.len(), |line| offset(line));
            at = end + 1;
            continue;
        } else if line.trim_matches(space).is_empty() {
            at
        } else {
            at += 1;
            continue;
        };
        scan(&answer[start..offset(line)], &mut visit);
        at = end + 1;
        start = lines.get(at).map_or(answer.len(), |line| offset(line));
    }
    scan(&answer[start..], &mut visit);
}

/// A table needs as many header cells as alignment cells, and at least one pipe.
fn table_columns(header: &str, align: &str) -> Option<usize> {
    if !align.contains('-')
        || !align
            .chars()
            .all(|c| space(c) || matches!(c, '|' | ':' | '-'))
        || header.trim_matches(space).is_empty()
        || !(header.contains('|') || align.contains('|'))
    {
        return None;
    }
    let align = cells(align);
    let valid = align.iter().all(|s| {
        let s = s.trim_matches(space);
        let s = s.strip_prefix(':').unwrap_or(s);
        let s = s.strip_suffix(':').unwrap_or(s);
        !s.is_empty() && s.bytes().all(|b| b == b'-')
    });
    (valid && !align.is_empty() && cells(header).len() == align.len()).then_some(align.len())
}

/// As in splitRow, escaped pipes and pipes within a backtick or dollar span belong to a cell.
fn cells(line: &str) -> Vec<&str> {
    let line = line.trim_matches(space);
    let mut cells = Vec::new();
    let mut start = 0;
    let mut at = 0;
    while let Some(c) = line[at..].chars().next() {
        let rest = &line[at..];
        let taken = match c {
            '\\' => rest[1..].chars().next().map(|c| 1 + c.len_utf8()),
            '`' => code(rest),
            '$' if !line[..at].ends_with(|c: char| c.is_ascii_digit())
                && !rest[1..].starts_with(|c: char| space(c) || c == '$') =>
            {
                // The row splitter skips to the first dollar eligible to close the span.
                rest[1..].match_indices('$').find_map(|(i, _)| {
                    let end = 1 + i;
                    (i > 0
                        && !rest[..end].ends_with(|c: char| space(c) || c == '\\')
                        && !rest[end + 1..].starts_with(|c: char| c.is_ascii_digit()))
                    .then_some(end + 1)
                })
            }
            '|' => {
                if at != 0 {
                    cells.push(&line[start..at]);
                }
                start = at + 1;
                None
            }
            _ => None,
        };
        at += taken.unwrap_or(c.len_utf8());
    }
    if !line.ends_with('|') || line.ends_with("\\|") {
        cells.push(&line[start..]);
    }
    cells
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
        let rest = &body[found + close.len()..];
        return (!empty && (end > at || rest.trim_matches(space).is_empty()))
            .then_some((end, rest));
    }
    None
}

/// Walks the text as the app's inline pattern does: code and maths are skipped whole, a bold
/// run is read on its own, and the numbers of every citation outside them are collected.
fn scan<'a>(text: &'a str, visit: &mut impl FnMut(&'a str)) {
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
            '*' => bold(rest)
                .map(|inside| {
                    scan(inside, visit);
                    4 + inside.len()
                })
                .or_else(|| {
                    emphasis(rest, text[..at].chars().next_back()).map(|inside| {
                        scan(inside, visit);
                        2 + inside.len()
                    })
                }),
            '[' => citation(rest).inspect(|&len| visit(&rest[..len])),
            _ => None,
        };
        at += taken.unwrap_or(c.len_utf8());
    }
}

/// The length of `` `code` ``: a backtick each side, something between, on one line.
fn code(rest: &str) -> Option<usize> {
    let end = rest[1..].find(['`', '\r', '\n'])?;
    (end > 0 && rest[1 + end..].starts_with('`')).then_some(end + 2)
}

/// The length of a formula that the two bytes at the start open and `close` ends on the same
/// line, with something between.
fn formula(rest: &str, close: &str) -> Option<usize> {
    let line = rest[2..]
        .split(|c| {
            matches!(c, '\n' | '\r')
                || (close.starts_with('\\') && matches!(c, '\u{2028}' | '\u{2029}'))
        })
        .next()?;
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
            '\n' | '\r' => return None,
            // A backslash takes the next character with it, but not a line end.
            '\\' => {
                chars.next().filter(|&(_, c)| !matches!(c, '\r' | '\n'))?;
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
    let line = rest.strip_prefix("**")?.split(['\n', '\r']).next()?;
    if line.chars().next().is_none_or(space) {
        return None;
    }
    line.char_indices()
        .skip(1)
        .find(|&(at, _)| line[at..].starts_with("**") && !line[..at].ends_with(space))
        .map(|(at, _)| &line[..at])
}

/// The UI's single-star emphasis excludes word characters and stars at the outer edges.
fn emphasis(rest: &str, before: Option<char>) -> Option<&str> {
    let word_or_star = |c: char| c.is_ascii_alphanumeric() || matches!(c, '_' | '*');
    if before.is_some_and(word_or_star) {
        return None;
    }
    let body = &rest[1..];
    let close = body.find(['*', '\n', '\r'])?;
    let inside = &body[..close];
    (!inside.is_empty()
        && !inside.starts_with(space)
        && !inside.ends_with(space)
        && body[close..].starts_with('*')
        && !body[close + 1..].starts_with(word_or_star))
    .then_some(inside)
}

/// Byte length of a group of one- to three-digit source numbers at the start of this slice.
fn citation(rest: &str) -> Option<usize> {
    let end = 1 + rest[1..].find(['[', ']'])?;
    let group = &rest[1..end];
    if !rest[end..].starts_with(']') || group.starts_with(space) || group.ends_with(space) {
        return None;
    }
    let mut numbers = group.split(',').map(|part| part.trim_matches(space));
    let digits = |n: &str| (1..=3).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit());
    if !numbers.all(digits) {
        return None;
    }
    Some(end + 1)
}
