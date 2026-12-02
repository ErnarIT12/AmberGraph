//! Excel workbooks to one Markdown table per sheet.
use super::epub::resolve;
use super::notes::{append_markdown, MAX_BYTES};
use super::office::{walk, Item, Package};
use super::table::{push_capped, render, MAX_COLUMNS, MAX_ROWS};
use super::{Error, Result};
use std::collections::HashMap;

const MAX_SHARED_STRINGS: usize = 1_000_000;

pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    extract_with_limit(bytes, MAX_BYTES)
}

fn extract_with_limit(bytes: &[u8], cap: u64) -> Result<(Option<String>, String)> {
    let mut package = Package::open(bytes)?;
    let workbook = package
        .read("xl/workbook.xml")?
        .ok_or(Error::InvalidDocument)?;
    let mut sheets = Vec::new(); // (name, relationship id)
    walk(&workbook, |item| {
        if let Item::Start(tag) = item {
            if tag.name == "sheet" {
                let name = tag.attr("name").unwrap_or("").to_owned();
                sheets.push((name, tag.attr("r:id").unwrap_or("").to_owned()));
            }
        }
    })?;
    let mut targets = HashMap::new();
    if let Some(rels) = package.read("xl/_rels/workbook.xml.rels")? {
        walk(&rels, |item| {
            if let Item::Start(tag) = item {
                if let (Some(id), Some(target)) = (tag.attr("Id"), tag.attr("Target")) {
                    targets.insert(id.to_owned(), target.to_owned());
                }
            }
        })?;
    }
    let shared = match package.read("xl/sharedStrings.xml")? {
        Some(xml) => shared_strings(&xml)?,
        None => Vec::new(),
    };

    let mut out = String::new();
    for (index, (name, rel)) in sheets.iter().enumerate() {
        let path = match targets.get(rel) {
            Some(target) => match target.strip_prefix('/') {
                Some(absolute) => resolve("", absolute)?,
                None => resolve("xl", target)?,
            },
            None => format!("xl/worksheets/sheet{}.xml", index + 1),
        };
        let Some(xml) = package.read(&path)? else {
            continue;
        };
        let (rows, extra) = sheet_rows(&xml, &shared, cap - out.len() as u64)?;
        let table = render(&rows, extra);
        if !table.is_empty() {
            let gap = if out.is_empty() { "" } else { "\n\n" };
            append_markdown(&mut out, &[gap, "## ", name.trim(), "\n\n", &table], cap)?;
        }
    }
    Ok((package.title(), out))
}

/// The text of each `<si>`: all `<t>` runs, rich-text runs included, phonetic hints excluded.
fn shared_strings(xml: &str) -> Result<Vec<String>> {
    let mut strings = Vec::new();
    let (mut current, mut in_t, mut phonetic) = (String::new(), false, 0usize);
    let mut too_many = false;
    walk(xml, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "si" => current.clear(),
            "rPh" => phonetic += 1,
            "t" => in_t = phonetic == 0,
            _ => (),
        },
        Item::End(name) => match name.as_str() {
            "t" => in_t = false,
            "rPh" => phonetic = phonetic.saturating_sub(1),
            "si" => {
                too_many |= strings.len() >= MAX_SHARED_STRINGS;
                if !too_many {
                    strings.push(std::mem::take(&mut current));
                }
            }
            _ => (),
        },
        Item::Text(text) if in_t => push_capped(&mut current, &text),
        Item::Text(_) => (),
    })?;
    if too_many {
        return Err(Error::TooLarge);
    }
    Ok(strings)
}

/// `A` is 0, `Z` 25, `AA` 26 ... `XFD` 16383.
fn column_index(letters: &str) -> Option<usize> {
    if letters.is_empty() || letters.len() > 3 {
        return None;
    }
    let n = letters.bytes().try_fold(0usize, |n, b| {
        b.is_ascii_uppercase()
            .then(|| n * 26 + (b - b'A') as usize + 1)
    })?;
    (n <= 16384).then(|| n - 1)
}

/// Column and row (both 0-based) of a reference like `C5`.
fn cell_ref(r: &str) -> Option<(usize, usize)> {
    let split = r.find(|c: char| c.is_ascii_digit())?;
    let row = r[split..].parse::<usize>().ok()?.checked_sub(1)?;
    Some((column_index(&r[..split])?, row))
}

/// Non-empty rows in file order, every value at the position its reference gives. Only the
/// first `MAX_ROWS` are kept; the second value counts the rest.
fn sheet_rows(xml: &str, shared: &[String], budget: u64) -> Result<(Vec<Vec<String>>, usize)> {
    // Repeated shared-string references can expand far beyond the XML input.
    let mut expanded_bytes = 0u64;
    let mut extra = 0;
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let (mut next_col, mut kind) = (0usize, String::new());
    let mut col = 0usize;
    let (mut value, mut inline) = (String::new(), String::new());
    let (mut in_v, mut in_t, mut in_is, mut phonetic) = (false, false, false, 0usize);
    walk(xml, |item| match item {
        _ if expanded_bytes > budget => (),
        Item::Start(tag) => match tag.name.as_str() {
            "row" => (row, next_col) = (Vec::new(), 0),
            "c" => {
                col = tag
                    .attr("r")
                    .and_then(cell_ref)
                    .map_or(next_col, |(col, _)| col);
                next_col = col + 1;
                kind = tag.attr("t").unwrap_or("n").to_owned();
                value.clear();
                inline.clear();
            }
            "v" => in_v = true,
            "is" => in_is = true,
            "rPh" => phonetic += 1,
            "t" => in_t = in_is && phonetic == 0,
            _ => (),
        },
        Item::Text(text) if in_v => push_capped(&mut value, &text),
        Item::Text(text) if in_t => push_capped(&mut inline, &text),
        Item::Text(_) => (),
        Item::End(name) => match name.as_str() {
            "v" => in_v = false,
            "t" => in_t = false,
            "is" => in_is = false,
            "rPh" => phonetic = phonetic.saturating_sub(1),
            "c" if col < MAX_COLUMNS => {
                let text = match kind.as_str() {
                    "s" => value
                        .trim()
                        .parse::<usize>()
                        .ok()
                        .and_then(|i| shared.get(i))
                        .cloned()
                        .unwrap_or_default(),
                    "inlineStr" => std::mem::take(&mut inline),
                    "b" => if value.trim() == "1" { "TRUE" } else { "FALSE" }.to_owned(),
                    _ => value.trim().to_owned(),
                };
                if !text.is_empty() {
                    if row.len() <= col {
                        row.resize(col + 1, String::new());
                    }
                    row[col] = text;
                }
            }
            "row" if !row.is_empty() => {
                let done = std::mem::take(&mut row);
                if rows.len() < MAX_ROWS {
                    expanded_bytes += done.iter().map(|cell| cell.len() as u64).sum::<u64>();
                    if expanded_bytes <= budget {
                        rows.push(done);
                    }
                } else {
                    extra += 1;
                }
            }
            _ => (),
        },
    })?;
    if expanded_bytes > budget {
        return Err(Error::TooLarge);
    }
    Ok((rows, extra))
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::super::office::tests::{core_xml, zip_of};
    use super::*;

    const WORKBOOK: &str = r#"<workbook xmlns:r="r"><sheets>
        <sheet name="Оценки" sheetId="1" r:id="rId1"/><sheet name="Пусто" sheetId="2" r:id="rId2"/>
        <sheet name="Data" sheetId="3" r:id="rId3"/></sheets></workbook>"#;
    const RELS: &str = r#"<Relationships>
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/>
        <Relationship Id="rId3" Target="worksheets/data.xml"/></Relationships>"#;
    const SHARED: &str = r#"<sst><si><t>Имя</t></si><si><r><t>Ба</t></r><r><t>лл</t></r></si>
        <si><t>Анна</t><rPh><t>ignored</t></rPh></si></sst>"#;
    const SHEET1: &str = r#"<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
        <row r="2"/>
        <row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>4.5</v></c><c r="D3" t="b"><v>1</v></c></row>
        <row r="5"><c r="B5" t="inlineStr"><is><t>вставка</t></is></c><c r="C5" t="str"><f>A1</f><v>fx</v></c></row>
        </sheetData></worksheet>"#;

    fn book(sheet1: &str) -> Vec<u8> {
        zip_of(&[
            ("xl/workbook.xml", WORKBOOK),
            ("xl/_rels/workbook.xml.rels", RELS),
            ("xl/sharedStrings.xml", SHARED),
            ("xl/worksheets/sheet1.xml", sheet1),
            ("xl/worksheets/sheet2.xml", "<worksheet><sheetData><row r=\"1\"><c r=\"A1\"/></row></sheetData></worksheet>"),
            ("xl/worksheets/data.xml", "<worksheet><sheetData><row><c><v>1</v></c><c t=\"inlineStr\"><is><t>x|y</t></is></c></row></sheetData></worksheet>"),
            ("docProps/core.xml", &core_xml("Журнал")),
        ])
    }

    #[test]
    fn columns_never_shift_and_empty_sheets_vanish() {
        let (title, md) = extract(&book(SHEET1)).unwrap();
        assert_eq!(title.as_deref(), Some("Журнал"));
        assert_eq!(
            md,
            "## Оценки\n\n| Имя |  | Балл |  |\n| --- | --- | --- | --- |\n| Анна |  | 4.5 | TRUE |\n|  | вставка | fx |  |\n\n## Data\n\n| 1 | x\\|y |\n| --- | --- |"
        );
    }

    #[test]
    fn caps_the_combined_markdown_including_formatting() {
        let bytes = book(SHEET1);
        let output = extract(&bytes).unwrap();
        let size = output.1.len() as u64;
        assert_eq!(extract_with_limit(&bytes, size).unwrap(), output);
        assert_eq!(extract_with_limit(&bytes, size - 1), Err(Error::TooLarge));
    }

    #[test]
    fn expanded_shared_cells_are_limited_while_reading_rows() {
        let xml = r#"<sheetData><row><c t="s"><v>0</v></c></row><row><c t="s"><v>0</v></c></row></sheetData>"#;
        let shared = ["abcd".to_owned()];
        assert_eq!(sheet_rows(xml, &shared, 7), Err(Error::TooLarge));
        assert_eq!(sheet_rows(xml, &shared, 8).unwrap().0.len(), 2);
    }

    #[test]
    fn memory_stays_bounded() {
        let big = "я".repeat(5000);
        let sst = format!("<sst><si><r><t>{big}</t></r><r><t>{big}</t></r></si></sst>");
        assert_eq!(shared_strings(&sst).unwrap()[0].chars().count(), 201);
        let rows: String = (1..=MAX_ROWS + 3)
            .map(|i| format!("<row r=\"{i}\"><c r=\"A{i}\"><v>{i}</v></c></row>"))
            .collect();
        let (kept, extra) =
            sheet_rows(&format!("<sheetData>{rows}</sheetData>"), &[], MAX_BYTES).unwrap();
        assert_eq!((kept.len(), extra), (MAX_ROWS, 3));
        let inline = format!("<c r=\"A1\" t=\"inlineStr\"><is><t>{big}</t></is></c>");
        let (kept, _) = sheet_rows(&format!("<row>{inline}</row>"), &[], MAX_BYTES).unwrap();
        assert_eq!(kept[0][0].chars().count(), 201);
    }

    #[test]
    fn references_and_limits() {
        assert_eq!(cell_ref("A1"), Some((0, 0)));
        assert_eq!(cell_ref("AA10"), Some((26, 9)));
        assert_eq!(cell_ref("XFD1048576"), Some((16383, 1_048_575)));
        assert_eq!(cell_ref("XFE1"), None);
        assert_eq!(cell_ref("A0"), None);
        assert_eq!(cell_ref("1"), None);
        let many = format!(
            "<sst>{}</sst>",
            "<si><t>a</t></si>".repeat(MAX_SHARED_STRINGS + 1)
        );
        assert_eq!(shared_strings(&many), Err(Error::TooLarge));
    }

    #[test]
    fn xlsx_files_import_and_broken_ones_fail_typed() {
        let (_temp, lib, outcome) = import_file("g.xlsx", &book(SHEET1));
        let note = note_of(&lib, &outcome);
        assert!(note.contains("kind: table") && note.contains("title: Журнал"));
        assert_eq!(failure("a.xlsx", b"nope"), Error::InvalidDocument);
        assert_eq!(
            failure("a.xlsx", &zip_of(&[("x", "y")])),
            Error::InvalidDocument
        );
        let blank = zip_of(&[
            ("xl/workbook.xml", WORKBOOK),
            ("xl/_rels/workbook.xml.rels", RELS),
            ("xl/worksheets/sheet1.xml", "<worksheet/>"),
        ]);
        assert_eq!(failure("a.xlsx", &blank), Error::NoText);
    }
}
