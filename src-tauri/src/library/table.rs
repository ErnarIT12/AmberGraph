//! Tabular data (CSV, TSV) as Markdown tables; also the shared renderer for spreadsheets.
use super::{Error, Result};

pub(super) const MAX_ROWS: usize = 5000;
pub(super) const MAX_COLUMNS: usize = 50;
const MAX_CELL_CHARS: usize = 200;

/// A Markdown table, the first row as header. Rows past the cap are only counted.
pub(super) fn render(rows: &[Vec<String>]) -> String {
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
        let cells = (0..columns).map(|i| cell(row.get(i).map_or("", String::as_str)));
        format!("| {} |", cells.collect::<Vec<_>>().join(" | "))
    };
    let mut lines = vec![line(&shown[0]), format!("|{}", " --- |".repeat(columns))];
    lines.extend(shown[1..].iter().map(line));
    let mut out = lines.join("\n");
    if rows.len() > shown.len() {
        out.push_str(&format!("\n\n… {} more rows", rows.len() - shown.len()));
    }
    out
}

fn cell(raw: &str) -> String {
    let flat = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let flat = if flat.chars().count() > MAX_CELL_CHARS {
        let cut: String = flat.chars().take(MAX_CELL_CHARS).collect();
        format!("{cut}…")
    } else {
        flat
    };
    flat.replace('|', "\\|")
}

/// Rows of delimiter-separated values; rows without any content are dropped.
pub(super) fn parse(text: &str, delimiter: char) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    let (mut row, mut field) = (Vec::new(), String::new());
    let (mut quoted, mut was_quoted) = (false, false);
    let mut chars = text.trim_start_matches('\u{feff}').chars().peekable();
    let mut end_row = |row: &mut Vec<String>, field: &mut String, was_quoted: &mut bool| {
        row.push(std::mem::take(field));
        *was_quoted = false;
        let finished = std::mem::take(row);
        if finished.iter().any(|c| !c.trim().is_empty()) {
            rows.push(finished);
        }
    };
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted => {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    quoted = false;
                }
            }
            '"' if field.is_empty() && !was_quoted => (quoted, was_quoted) = (true, true),
            c if c == delimiter && !quoted => {
                row.push(std::mem::take(&mut field));
                was_quoted = false;
            }
            '\r' | '\n' if !quoted => {
                if c == '\r' && chars.peek() == Some(&'\n') {
                    chars.next();
                }
                end_row(&mut row, &mut field, &mut was_quoted);
            }
            c => field.push(c),
        }
    }
    end_row(&mut row, &mut field, &mut was_quoted);
    rows
}

/// CSV or TSV (by extension) to a Markdown table.
pub(super) fn extract(bytes: &[u8], delimiter: char) -> Result<(Option<String>, String)> {
    let text = std::str::from_utf8(bytes).map_err(|_| Error::InvalidText)?;
    Ok((None, render(&parse(text, delimiter))))
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::*;

    fn rows(text: &str, d: char) -> Vec<Vec<String>> {
        parse(text, d)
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
        let md = render(&rows(&format!("h1,h2\n\"a|b\nc\",{long}\n1"), ','));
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
        let md = render(&rows(&body, ','));
        assert!(md.starts_with("| 0 | 1 | 2 |"));
        assert_eq!(md.lines().next().unwrap().matches(" | ").count(), 49);
        assert!(md.ends_with("\n\n… 2 more rows"));
        assert_eq!(md.lines().count(), 2 + MAX_ROWS - 1 + 2);
    }

    #[test]
    fn csv_and_tsv_files_import_as_tables() {
        let (_temp, lib, outcome) = import_file("grades.csv", "имя;балл\nАнна;5".as_bytes());
        // A semicolon is not the delimiter, so the single column keeps its text.
        assert!(note_of(&lib, &outcome).contains("| имя;балл |"));
        let (_temp, lib, outcome) = import_file("t.tsv", b"a\tb\n1\t2");
        let note = note_of(&lib, &outcome);
        assert!(
            note.contains("kind: table") && note.ends_with("| a | b |\n| --- | --- |\n| 1 | 2 |")
        );
        assert_eq!(failure("e.csv", b"\n\n,,\n"), Error::NoText);
        assert_eq!(failure("bad.csv", &[0xff, 0xfe, b'a']), Error::InvalidText);
    }
}
