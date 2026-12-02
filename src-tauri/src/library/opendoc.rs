//! OpenDocument text and presentations (ODT, ODP) to Markdown.
use super::docx::{push_cell, push_row, table};
use super::notes::{append_markdown, MAX_BYTES};
use super::office::{walk, Item, Package};
use super::{Error, Result};

/// Returns the document title (from meta.xml) and its Markdown.
pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    let mut package = Package::open(bytes)?;
    let xml = package.read("content.xml")?.ok_or(Error::InvalidDocument)?;
    Ok((package.title_in("meta.xml"), markdown(&xml)?))
}

/// Declared runs of spaces (`text:c`) are cut to this many, and stop once a paragraph holds
/// this many bytes, so a tiny file cannot expand into a huge one.
const MAX_SPACES: usize = 16;
const MAX_PARA_FILL: usize = 4096;

#[derive(Default)]
struct Para {
    text: String,
    heading: usize,
    list: bool,
}

/// A page name worth showing: LibreOffice's defaults ("page1") say nothing.
fn slide_title(number: usize, name: Option<&str>) -> String {
    let named = name.map(str::trim).filter(|n| {
        !n.is_empty()
            && !n
                .strip_prefix("page")
                .is_some_and(|d| d.parse::<u32>().is_ok())
    });
    format!(
        "## {}",
        named.map_or_else(|| format!("Slide {number}"), str::to_owned)
    )
}

fn markdown(xml: &str) -> Result<String> {
    markdown_within(xml, MAX_BYTES)
}

fn markdown_within(xml: &str, cap: u64) -> Result<String> {
    let (mut out, mut last_list, mut too_large) = (String::new(), false, false);
    let mut pending_slide: Option<String> = None;
    let mut slides = 0;
    let mut push = |block: String, list: bool, slide: &mut Option<String>| {
        for block in slide.take().into_iter().chain([block]) {
            let gap = match () {
                _ if out.is_empty() => "",
                _ if list && last_list => "\n",
                _ => "\n\n",
            };
            too_large |= append_markdown(&mut out, &[gap, &block], cap).is_err();
        }
        last_list = list;
    };
    let mut paras: Vec<Para> = Vec::new();
    let (mut lists, mut notes) = (0usize, 0usize);
    let (mut depth, mut rows, mut row, mut cell) = (0, Vec::new(), Vec::new(), String::new());
    let mut extra = 0;
    walk(xml, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "p" => paras.push(Para {
                list: lists > 0,
                ..Para::default()
            }),
            "h" => paras.push(Para {
                heading: tag
                    .attr("text:outline-level")
                    .and_then(|n| n.parse::<usize>().ok())
                    .map_or(1, |n| n.clamp(1, 3)),
                ..Para::default()
            }),
            "list" => lists += 1,
            "s" => {
                let count = tag.attr("text:c").and_then(|c| c.parse().ok()).unwrap_or(1);
                if let Some(para) = paras.last_mut().filter(|p| p.text.len() < MAX_PARA_FILL) {
                    para.text.push_str(&" ".repeat(count.min(MAX_SPACES)));
                }
            }
            "tab" | "line-break" => {
                if let Some(para) = paras.last_mut() {
                    para.text.push(if tag.name == "tab" { '\t' } else { ' ' });
                }
            }
            "annotation" => notes += 1,
            "page" => {
                slides += 1;
                pending_slide = Some(slide_title(slides, tag.attr("draw:name")));
            }
            "table" => {
                depth += 1;
                if depth == 1 {
                    (rows, extra) = (Vec::new(), 0);
                }
            }
            "table-row" if depth == 1 => row = Vec::new(),
            "table-cell" if depth == 1 => cell = String::new(),
            _ => (),
        },
        Item::Text(text) if notes == 0 => {
            if let Some(para) = paras.last_mut() {
                para.text.push_str(&text);
            }
        }
        Item::Text(_) => (),
        Item::End(name) => match name.as_str() {
            "annotation" => notes = notes.saturating_sub(1),
            "list" => lists = lists.saturating_sub(1),
            "p" | "h" => {
                let Some(para) = paras.pop() else { return };
                let text = para.text.trim();
                if text.is_empty() || notes > 0 {
                    return;
                }
                if depth > 0 {
                    if !cell.is_empty() {
                        cell.push(' ');
                    }
                    cell.push_str(text);
                } else if para.heading > 0 {
                    let block = format!("{} {text}", "#".repeat(para.heading));
                    push(block, false, &mut pending_slide);
                } else if para.list {
                    push(format!("- {text}"), true, &mut pending_slide);
                } else {
                    push(text.to_owned(), false, &mut pending_slide);
                }
            }
            "table-cell" if depth == 1 => push_cell(&mut row, std::mem::take(&mut cell)),
            "table-row" if depth == 1 => push_row(&mut rows, &mut extra, std::mem::take(&mut row)),
            "table" => {
                depth -= 1;
                if depth == 0 {
                    if let Some(block) = table(&rows, extra) {
                        push(block, false, &mut pending_slide);
                    }
                }
            }
            _ => (),
        },
    })?;
    if too_large {
        return Err(Error::TooLarge);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::super::office::tests::zip_of;
    use super::*;

    const NS: &str =
        r#"xmlns:office="o" xmlns:text="t" xmlns:table="b" xmlns:draw="d" xmlns:dc="c""#;

    fn content(body: &str) -> String {
        format!("<office:document-content {NS}><office:body>{body}</office:body></office:document-content>")
    }

    #[test]
    fn writer_documents_keep_headings_lists_and_tables() {
        let xml = content(
            r#"<text:h text:outline-level="1">Память</text:h>
            <text:p>Тело<text:s text:c="2"/>и<text:tab/>вкладка<text:line-break/>конец</text:p>
            <text:list><text:list-item><text:p>раз</text:p></text:list-item>
            <text:list-item><text:p>два</text:p></text:list-item></text:list>
            <text:h text:outline-level="5">Глубоко</text:h>
            <table:table><table:table-row><table:table-cell><text:p>A|</text:p></table:table-cell>
            <table:table-cell><text:p>B</text:p></table:table-cell></table:table-row>
            <table:table-row><table:table-cell><text:p>1</text:p></table:table-cell>
            <table:table-cell/></table:table-row></table:table>
            <text:p><office:annotation><text:p>comment</text:p></office:annotation>after</text:p>"#,
        );
        assert_eq!(
            markdown(&xml).unwrap(),
            "# Память\n\nТело  и\tвкладка конец\n\n- раз\n- два\n\n### Глубоко\n\n| A\\| | B |\n| --- | --- |\n| 1 |  |\n\nafter"
        );
    }

    #[test]
    fn long_cells_are_kept_whole_and_the_output_is_bounded_across_tables() {
        let long = "слово ".repeat(100);
        let table = format!(
            "<table:table><table:table-row><table:table-cell><text:p>{long}</text:p></table:table-cell></table:table-row></table:table>"
        );
        let xml = content(&table.repeat(20));
        let md = markdown(&xml).unwrap();
        assert!(md.contains(long.trim()));
        let size = md.len() as u64;
        assert_eq!(markdown_within(&xml, size).unwrap(), md);
        assert_eq!(markdown_within(&xml, size - 1), Err(Error::TooLarge));
    }

    #[test]
    fn huge_tables_are_cut_while_they_are_read() {
        use super::super::table::{MAX_COLUMNS, MAX_ROWS};
        let row = "<table:table-row><table:table-cell><text:p>x</text:p></table:table-cell></table:table-row>";
        let wide = format!(
            "<table:table-row>{}</table:table-row>",
            "<table:table-cell/>".repeat(500)
        );
        let xml = content(&format!(
            "<table:table>{wide}{}</table:table>",
            row.repeat(MAX_ROWS + 10)
        ));
        let md = markdown(&xml).unwrap();
        assert!(md.ends_with("… 11 more rows"));
        assert_eq!(
            md.lines().next().unwrap().matches(" | ").count(),
            MAX_COLUMNS - 1
        );
    }

    #[test]
    fn space_runs_cannot_amplify() {
        let spaces = r#"<text:s text:c="999999999"/>"#.repeat(20_000);
        let xml = content(&format!("<text:p>a{spaces}b</text:p>"));
        let md = markdown(&xml).unwrap();
        assert!(md.len() < 5000, "{}", md.len());
    }

    #[test]
    fn slides_get_headings_and_the_title_comes_from_meta() {
        let xml = content(
            r#"<draw:page draw:name="page1"><text:p>Intro</text:p></draw:page>
            <draw:page draw:name="Итоги"><text:list><text:list-item><text:p>вывод</text:p></text:list-item></text:list></draw:page>
            <draw:page draw:name="page3"/>"#,
        );
        let meta = format!(
            r#"<office:document-meta {NS}><office:meta><dc:title>Лекция</dc:title></office:meta></office:document-meta>"#
        );
        let deck = zip_of(&[("content.xml", &xml), ("meta.xml", &meta)]);
        let (_temp, lib, outcome) = import_file("a.odp", &deck);
        let note = note_of(&lib, &outcome);
        assert!(note.contains("title: Лекция") && note.contains("kind: odp"));
        assert!(
            note.ends_with("## Slide 1\n\nIntro\n\n## Итоги\n\n- вывод"),
            "{note}"
        );
        let doc = zip_of(&[("content.xml", &content("<text:p>Hi</text:p>"))]);
        let (_temp, lib, outcome) = import_file("plain.odt", &doc);
        assert!(note_of(&lib, &outcome).contains("title: plain"));
    }

    #[test]
    fn broken_documents_are_typed_errors() {
        assert_eq!(failure("a.odt", b"nope"), Error::InvalidDocument);
        assert_eq!(
            failure("a.odt", &zip_of(&[("x", "y")])),
            Error::InvalidDocument
        );
        let empty = zip_of(&[("content.xml", &content(""))]);
        assert_eq!(failure("a.odt", &empty), Error::NoText);
    }
}
