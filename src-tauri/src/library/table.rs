//! Tabular data (CSV, TSV) as Markdown tables; also the shared renderer for spreadsheets.
use super::{Error, Result};

pub(super) const MAX_ROWS: usize = 5000;
pub(super) const MAX_COLUMNS: usize = 50;
const MAX_CELL_CHARS: usize = 200;

/// Appends `src` to `dst`, keeping at most one char more than a rendered cell shows.
pub(super) fn push_capped(dst: &mut String, src: &str) {
    let room = (MAX_CELL_CHARS + 1).saturating_sub(dst.chars().count());
    dst.extend(src.chars().take(room));
}

/// A Markdown table, the first row as header. `extra` counts rows the reader dropped past
/// the cap; rows past the cap in `rows` itself are counted too.
pub(super) fn render(rows: &[Vec<String>], extra: usize) -> String {
    render_cells(rows, extra, true)
}

/// Like `render`; without `clip`, cell text is kept whole (the caller's budget limits it).
pub(super) fn render_cells(rows: &[Vec<String>], extra: usize, clip: bool) -> String {
    let dropped = rows.len().saturating_sub(MAX_ROWS) + extra;
    let shown = &rows[..rows.len().min(MAX_ROWS)];
    let columns = shown
        .iter()
        .map(Vec::len)
        .max()
        .unwrap_or(0)
        .min(MAX_COLUMNS);
    if columns == 0 {
        return String::new();
    }
    let line = |row: &Vec<String>| {
        let cells = (0..columns).map(|i| cell(row.get(i).map_or("", String::as_str), clip));
        format!("| {} |", cells.collect::<Vec<_>>().join(" | "))
    };
    let mut lines = vec![line(&shown[0]), format!("|{}", " --- |".repeat(columns))];
    lines.extend(shown[1..].iter().map(line));
    let mut out = lines.join("\n");
    if dropped > 0 {
        out.push_str(&format!("\n\n… {dropped} more rows"));
    }
    out
}

fn cell(raw: &str, clip: bool) -> String {
    let flat = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let flat = if clip && flat.chars().count() > MAX_CELL_CHARS {
        let cut: String = flat.chars().take(MAX_CELL_CHARS).collect();
        format!("{cut}…")
    } else {
        flat
    };
    flat.replace('|', "\\|")
}

/// Rows of delimiter-separated values; rows without any content are dropped. Memory stays
/// bounded: cells are clipped, columns past the cap dropped, rows past the cap only counted
/// (the second value).
pub(super) fn parse(text: &str, delimiter: char) -> (Vec<Vec<String>>, usize) {
    let mut rows = Vec::new();
    let mut extra = 0;
    let (mut row, mut field) = (Vec::new(), String::new());
    let (mut quoted, mut was_quoted) = (false, false);
    let mut chars = text.trim_start_matches('\u{feff}').chars().peekable();
    let end_field = |row: &mut Vec<String>, field: &mut String| {
        let done = std::mem::take(field);
        if row.len() < MAX_COLUMNS {
            row.push(done);
        }
    };
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted => {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    push_capped(&mut field, "\"");
                } else {
                    quoted = false;
                }
            }
            '"' if field.is_empty() && !was_quoted => (quoted, was_quoted) = (true, true),
            c if c == delimiter && !quoted => {
                end_field(&mut row, &mut field);
                was_quoted = false;
            }
            '\r' | '\n' if !quoted => {
                if c == '\r' && chars.peek() == Some(&'\n') {
                    chars.next();
                }
                end_field(&mut row, &mut field);
                was_quoted = false;
                let finished = std::mem::take(&mut row);
                if finished.iter().any(|c| !c.trim().is_empty()) {
                    if rows.len() < MAX_ROWS {
                        rows.push(finished);
                    } else {
                        extra += 1;
                    }
                }
            }
            c => push_capped(&mut field, c.encode_utf8(&mut [0; 4])),
        }
    }
    end_field(&mut row, &mut field);
    if row.iter().any(|c| !c.trim().is_empty()) {
        if rows.len() < MAX_ROWS {
            rows.push(row);
        } else {
            extra += 1;
        }
    }
    (rows, extra)
}

/// The most frequent of `,` `;` and tab in the first line outside quotes (comma on a tie).
fn sniff(text: &str) -> char {
    let mut counts = [(',', 0usize), (';', 0), ('\t', 0)];
    let mut quoted = false;
    for c in text.trim_start_matches('\u{feff}').chars() {
        match c {
            '"' => quoted = !quoted,
            '\n' | '\r' if !quoted => break,
            c if !quoted => {
                if let Some(entry) = counts.iter_mut().find(|(d, _)| *d == c) {
                    entry.1 += 1;
                }
            }
            _ => (),
        }
    }
    counts
        .iter()
        .fold(
            (',', 0),
            |best, &(d, n)| if n > best.1 { (d, n) } else { best },
        )
        .0
}

/// CSV or TSV to a Markdown table; without a `delimiter` it is sniffed from the first line.
pub(super) fn extract(bytes: &[u8], delimiter: Option<char>) -> Result<(Option<String>, String)> {
    let text = std::str::from_utf8(bytes).map_err(|_| Error::InvalidText)?;
    let (rows, extra) = parse(text, delimiter.unwrap_or_else(|| sniff(text)));
    Ok((None, render(&rows, extra)))
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::*;

    fn rows(text: &str, d: char) -> Vec<Vec<String>> {
        parse(text, d).0
    }

    #[test]
    fn quotes_escapes_newlines_and_bom() {
        let csv =
            "\u{feff}name,note\r\n\"Smith, J\",\"say \"\"hi\"\"\nthere\"\r\n\r\nлёд,\r\nlast,x";
        assert_eq!(
            rows(csv, ','),
            vec![
                vec!["name", "note"],
                vec!["Smith, J", "say \"hi\"\nthere"],
                vec!["лёд", ""],
                vec!["last", "x"],
            ]
        );
        assert_eq!(rows("a\tb\n1\t\"2\t3\"", '\t')[1], vec!["1", "2\t3"]);
        assert_eq!(rows("a,b\"c,\"d", ','), vec![vec!["a", "b\"c", "d"]]);
    }

    #[test]
    fn markdown_table_escapes_and_truncates() {
        let long = "я".repeat(250);
        let md = render(&rows(&format!("h1,h2\n\"a|b\nc\",{long}\n1"), ','), 0);
        let lines: Vec<_> = md.lines().collect();
        assert_eq!(lines[0], "| h1 | h2 |");
        assert_eq!(lines[1], "| --- | --- |");
        assert_eq!(lines[2], format!("| a\\|b c | {}… |", "я".repeat(200)));
        assert_eq!(lines[3], "| 1 |  |");
    }

    #[test]
    fn row_and_column_caps_note_the_rest() {
        let wide = (0..60).map(|i| i.to_string()).collect::<Vec<_>>().join(",");
        let body = (0..MAX_ROWS + 2)
            .map(|_| wide.clone())
            .collect::<Vec<_>>()
            .join("\n");
        let (parsed, extra) = parse(&body, ',');
        assert_eq!((parsed.len(), extra), (MAX_ROWS, 2));
        let md = render(&parsed, extra);
        assert!(md.starts_with("| 0 | 1 | 2 |"));
        assert_eq!(md.lines().next().unwrap().matches(" | ").count(), 49);
        assert!(md.ends_with("\n\n… 2 more rows"));
        assert_eq!(md.lines().count(), 2 + MAX_ROWS - 1 + 2);
        assert!(parsed.iter().all(|r| r.len() == MAX_COLUMNS));
        let (cells, _) = parse(&format!("{}\n", "z".repeat(10_000)), ',');
        assert_eq!(cells[0][0].chars().count(), MAX_CELL_CHARS + 1);
    }

    #[test]
    fn the_delimiter_is_sniffed_from_the_first_line() {
        assert_eq!(sniff("a;b;c\n1,2,3"), ';');
        assert_eq!(sniff("\"a;b;c\",d\n"), ',');
        assert_eq!(sniff("a\tb\tc,d"), '\t');
        assert_eq!(sniff("single"), ',');
        let (_temp, lib, outcome) = import_file("ru.csv", "имя;балл\nАнна;5".as_bytes());
        assert!(note_of(&lib, &outcome).ends_with("| имя | балл |\n| --- | --- |\n| Анна | 5 |"));
    }

    #[test]
    fn csv_and_tsv_files_import_as_tables() {
        let (_temp, lib, outcome) = import_file("t.tsv", b"a\tb\n1\t2");
        let note = note_of(&lib, &outcome);
        assert!(
            note.contains("kind: table") && note.ends_with("| a | b |\n| --- | --- |\n| 1 | 2 |")
        );
        assert_eq!(failure("e.csv", b"\n\n,,\n"), Error::NoText);
        assert_eq!(failure("bad.csv", &[0xff, 0xfe, b'a']), Error::InvalidText);
    }
}
