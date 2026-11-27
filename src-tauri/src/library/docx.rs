//! Word documents to Markdown: headings, paragraphs, list items and simple tables.
use super::office::{walk, Item, Package};
use super::{Error, Result};

/// Returns the document title (if the file has one) and its Markdown.
pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    let mut package = Package::open(bytes)?;
    let xml = package
        .read("word/document.xml")?
        .ok_or(Error::InvalidDocument)?;
    let text = markdown(&xml)?;
    if text.is_empty() {
        return Err(Error::NoText);
    }
    Ok((package.title(), text))
}

#[derive(Default)]
struct Para {
    text: String,
    heading: usize,
    list: bool,
}

/// `Heading1`/`heading 2`/`Title` become `#`/`##`/`###`; deeper levels stay at `###`.
fn heading_level(style: &str) -> usize {
    let style = style.to_ascii_lowercase().replace(' ', "");
    if style == "title" {
        return 1;
    }
    style
        .strip_prefix("heading")
        .and_then(|n| n.parse::<usize>().ok())
        .map_or(0, |n| n.clamp(1, 3))
}

pub(super) fn table(rows: &[Vec<String>]) -> Option<String> {
    let columns = rows.iter().map(Vec::len).max()?;
    if rows.iter().flatten().all(|cell| cell.is_empty()) {
        return None;
    }
    let line = |row: &[String]| {
        let cells = (0..columns).map(|i| row.get(i).map_or("", String::as_str).replace('|', "\\|"));
        format!("| {} |", cells.collect::<Vec<_>>().join(" | "))
    };
    let divider = format!("|{}", " --- |".repeat(columns));
    let mut lines = vec![line(&rows[0]), divider];
    lines.extend(rows[1..].iter().map(|row| line(row)));
    Some(lines.join("\n"))
}

pub(super) fn markdown(xml: &str) -> Result<String> {
    let (mut out, mut last_list) = (String::new(), false);
    let mut push = |block: String, list: bool| {
        if !out.is_empty() {
            out.push_str(if list && last_list { "\n" } else { "\n\n" });
        }
        out.push_str(&block);
        last_list = list;
    };
    // A stack, because text boxes nest paragraphs inside a paragraph.
    let mut paras: Vec<Para> = Vec::new();
    let mut in_text = false;
    let (mut depth, mut rows, mut row, mut cell) = (0, Vec::new(), Vec::new(), String::new());
    walk(xml, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "p" => paras.push(Para::default()),
            "pStyle" => {
                if let (Some(para), Some(style)) = (paras.last_mut(), tag.attr("w:val")) {
                    para.heading = heading_level(style);
                }
            }
            "numPr" => {
                if let Some(para) = paras.last_mut() {
                    para.list = true;
                }
            }
            "t" => in_text = true,
            "tab" | "br" | "cr" => {
                if let Some(para) = paras.last_mut() {
                    para.text.push(if tag.name == "tab" { '\t' } else { ' ' });
                }
            }
            "tbl" => {
                depth += 1;
                if depth == 1 {
                    rows = Vec::new();
                }
            }
            // Nested tables flatten into the cell of the outer one.
            "tr" if depth == 1 => row = Vec::new(),
            "tc" if depth == 1 => cell = String::new(),
            _ => (),
        },
        Item::Text(text) if in_text => {
            if let Some(para) = paras.last_mut() {
                para.text.push_str(&text);
            }
        }
        Item::Text(_) => (),
        Item::End(name) => match name.as_str() {
            "t" => in_text = false,
            "p" => {
                let Some(para) = paras.pop() else { return };
                let text = para.text.trim();
                if text.is_empty() {
                    return;
                }
                if depth > 0 {
                    if !cell.is_empty() {
                        cell.push(' ');
                    }
                    cell.push_str(text);
                } else if para.heading > 0 {
                    push(format!("{} {text}", "#".repeat(para.heading)), false);
                } else if para.list {
                    push(format!("- {text}"), true);
                } else {
                    push(text.to_owned(), false);
                }
            }
            "tc" if depth == 1 => row.push(std::mem::take(&mut cell)),
            "tr" if depth == 1 => rows.push(std::mem::take(&mut row)),
            "tbl" => {
                depth -= 1;
                if depth == 0 {
                    if let Some(block) = table(&rows) {
                        push(block, false);
                    }
                }
            }
            _ => (),
        },
    })?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::office::tests::{core_xml, zip_of};
    use super::super::{notes::Outcome, tests::*};
    use super::*;

    const W: &str = r#"xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main""#;

    fn body(inner: &str) -> String {
        format!(r#"<w:document {W}><w:body>{inner}</w:body></w:document>"#)
    }
    fn para(style: &str, text: &str) -> String {
        format!(
            r#"<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr><w:r><w:t>{text}</w:t></w:r></w:p>"#
        )
    }

    #[test]
    fn headings_paragraphs_and_lists() {
        let list = |t: &str| {
            format!(
                r#"<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>{t}</w:t></w:r></w:p>"#
            )
        };
        let xml = body(&format!(
            "{}{}{}{}{}{}{}",
            para("Heading1", "Память"),
            para("Normal", "Тело &amp; &lt;i&gt;"),
            para("Heading2", "Част"),
            list("раз"),
            list("два"),
            para("Heading4", "Глубоко"),
            r#"<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t></w:r><w:r><w:drawing/></w:r></w:p><w:p/>"#,
        ));
        assert_eq!(
            markdown(&xml).unwrap(),
            "# Память\n\nТело & <i>\n\n## Част\n\n- раз\n- два\n\n### Глубоко\n\na\tb"
        );
    }

    #[test]
    fn tables_become_markdown_and_nested_text_flattens() {
        let cell = |t: &str| format!("<w:tc><w:p><w:r><w:t>{t}</w:t></w:r></w:p></w:tc>");
        let xml = body(&format!(
            "<w:tbl><w:tr>{}{}</w:tr><w:tr>{}<w:tc><w:tbl><w:tr>{}</w:tr></w:tbl></w:tc></w:tr></w:tbl>{}",
            cell("Term"),
            cell("Def|n"),
            cell("x"),
            cell("inner"),
            para("Normal", "after")
        ));
        assert_eq!(
            markdown(&xml).unwrap(),
            "| Term | Def\\|n |\n| --- | --- |\n| x | inner |\n\nafter"
        );
    }

    #[test]
    fn malformed_and_empty_documents_are_typed_errors() {
        assert_eq!(markdown("<w:p><w:t>"), Err(Error::InvalidDocument));
        assert_eq!(
            extract(&zip_of(&[("word/document.xml", &body(""))])).err(),
            Some(Error::NoText)
        );
        assert_eq!(
            extract(&zip_of(&[("other", "x")])).err(),
            Some(Error::InvalidDocument)
        );
        assert_eq!(extract(b"PK junk").err(), Some(Error::InvalidDocument));
    }

    #[test]
    fn import_stores_a_docx_note_with_its_title_and_is_searchable() {
        let (temp, lib) = setup();
        let file =
            |name: &str, entries: &[(&str, &str)]| write(temp.path(), name, &zip_of(entries));
        let doc = body(&para("Heading1", "Фотосинтез"));
        let titled = file(
            "lecture.docx",
            &[
                ("word/document.xml", &doc),
                ("docProps/core.xml", &core_xml("Биология 9")),
            ],
        );
        let plain = file(
            "Конспект.DOCX",
            &[("word/document.xml", &body(&para("Normal", "Клетка")))],
        );
        let bad = write(temp.path(), "broken.docx", b"nope");
        let results = lib.import(&[titled, plain, bad]).unwrap();
        assert!(matches!(results[0].outcome, Outcome::Imported { .. }));
        assert!(matches!(results[1].outcome, Outcome::Imported { .. }));
        assert!(matches!(
            results[2].outcome,
            Outcome::Failed {
                error: Error::InvalidDocument
            }
        ));
        let vault = lib.vault().unwrap();
        let db = lib.connection(&vault).unwrap();
        let docs = super::super::index::list(&db).unwrap();
        let mut found: Vec<_> = docs
            .iter()
            .map(|d| (d.title.as_str(), d.kind.as_str()))
            .collect();
        found.sort();
        assert_eq!(found, [("Биология 9", "docx"), ("Конспект", "docx")]);
        let hits = super::super::search::find(&db, "фотосинтез", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(lib
            .read(uuid::Uuid::parse_str(&hits[0].document_id).unwrap())
            .unwrap()
            .contains("# Фотосинтез"));
    }
}
