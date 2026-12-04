//! EPUB books to Markdown: the spine's chapters in reading order, with a marker line where a
//! printed page starts if the book says where.
use super::cleanup::{self, MARK};
use super::office::{walk, Item, Package, MAX_ENTRIES};
use super::{html, notes::MAX_BYTES, Error, Result};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, Read, Seek};

const NCX: &str = "application/x-dtbncx+xml";
/// The pages of a book's page list: by archive path, then by element id.
type Targets = HashMap<String, HashMap<String, u32>>;

/// A chapter of the spine that has text.
struct Chapter {
    /// Its place in the spine.
    at: usize,
    path: String,
    title: Option<String>,
    text: String,
    breaks: Vec<html::Break>,
}

/// Returns the book title (if the OPF has one) and the chapters as Markdown. The archive is
/// read from `file` entry by entry, so its images never take memory.
pub(super) fn extract(file: File) -> Result<(Option<String>, String)> {
    let mut package = Package::new(BufReader::new(file))?;
    let container = package
        .read("META-INF/container.xml")?
        .ok_or(Error::InvalidDocument)?;
    let mut opf_path = None;
    walk(&container, |item| {
        if let Item::Start(tag) = item {
            if tag.name == "rootfile" && opf_path.is_none() {
                opf_path = tag.attr("full-path").map(str::to_owned);
            }
        }
    })?;
    let opf_path = resolve("", &opf_path.ok_or(Error::InvalidDocument)?)?;
    let opf = package.read(&opf_path)?.ok_or(Error::InvalidDocument)?;
    let dir = opf_path.rsplit_once('/').map_or("", |(dir, _)| dir);

    let (mut manifest, mut spine) = (HashMap::new(), Vec::new());
    let (mut nav, mut ncx) = (None, None);
    let (mut title, mut in_title) = (String::new(), false);
    // One file per printed page, as the package declares it.
    let (mut fixed, mut in_layout) = (false, false);
    walk(&opf, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "item" => {
                if let (Some(id), Some(href)) = (tag.attr("id"), tag.attr("href")) {
                    manifest.insert(id.to_owned(), href.to_owned());
                    let mut properties = tag.attr("properties").unwrap_or("").split_whitespace();
                    if properties.any(|p| p == "nav") {
                        nav = Some(href.to_owned());
                    }
                    if tag.attr("media-type") == Some(NCX) {
                        ncx = Some(href.to_owned());
                    }
                }
            }
            "itemref" => spine.extend(tag.attr("idref").map(str::to_owned)),
            // With `refines` the property speaks of one item, not of the book.
            "meta" => {
                in_layout = tag.attr("property") == Some("rendition:layout")
                    && tag.attr("refines").is_none();
            }
            "title" => in_title = title.is_empty(),
            _ => (),
        },
        Item::End(name) if name == "title" => in_title = false,
        Item::End(name) if name == "meta" => in_layout = false,
        Item::Text(text) if in_title => title.push_str(&text),
        Item::Text(text) if in_layout => fixed |= text.trim() == "pre-paginated",
        _ => (),
    })?;
    // A package has few entries, so a longer spine only repeats them.
    if spine.len() > MAX_ENTRIES {
        return Err(Error::TooLarge);
    }
    let title = squash(&title);
    // The page list of the navigation document, else of the older NCX.
    let mut targets = Targets::new();
    for (href, read) in [
        (nav, nav_pages as fn(&str) -> Vec<(String, String)>),
        (ncx, ncx_pages),
    ] {
        if let (true, Some(href)) = (targets.is_empty(), href) {
            targets = page_list(&mut package, dir, &href, read)?;
        }
    }

    let mut chapters = Vec::new();
    let mut size = 0u64;
    let no_targets = HashMap::new();
    for (at, idref) in spine.iter().enumerate() {
        let Some(href) = manifest.get(idref) else {
            continue;
        };
        // A chapter that escapes the archive makes the whole book untrustworthy.
        let href = href.split('#').next().unwrap_or("");
        let path = resolve(dir, href)?;
        let Some(xhtml) = package.read(&path)? else {
            continue;
        };
        let html::Paged {
            title: page_title,
            text,
            breaks,
        } = html::to_paged_markdown(&xhtml, targets.get(&path).unwrap_or(&no_targets))?;
        if text.is_empty() {
            continue;
        }
        size += text.len() as u64 + 2;
        if size > MAX_BYTES {
            return Err(Error::TooLarge);
        }
        let page_title = page_title
            .map(|t| squash(&t))
            .filter(|t| !t.is_empty() && !same(t, &title) && !same(t, file_name(&path)));
        chapters.push(Chapter {
            at,
            path,
            title: page_title,
            text: cleanup::join_words(&text),
            breaks,
        });
    }
    let pages = pages(&mut chapters, &targets, fixed.then_some(spine.len()));
    let chapters = chapters.into_iter().map(|c| (c.title, c.text)).collect();
    let out = cleanup::place_marks(&assemble(chapters, MAX_BYTES)?, &pages);
    if out.len() as u64 > MAX_BYTES {
        return Err(Error::TooLarge);
    }
    Ok(((!title.is_empty()).then_some(title), out))
}

/// The page that starts at each `MARK` of the chapters, in order. The page list decides if
/// every one of its pages was found, else the page-break elements; a book without either
/// that has one file per page (`fixed`: the length of its spine) is numbered like a PDF.
fn pages(chapters: &mut [Chapter], targets: &Targets, fixed: Option<usize>) -> Vec<Option<u32>> {
    let found: HashSet<(&str, &str)> = chapters
        .iter()
        .flat_map(|c| {
            let ids = c.breaks.iter().filter_map(|b| b.target.as_deref());
            ids.map(|id| (c.path.as_str(), id))
        })
        .collect();
    let wanted: usize = targets.values().map(HashMap::len).sum();
    let listed = !found.is_empty() && found.len() == wanted;
    let breaks = chapters
        .iter()
        .any(|c| c.breaks.iter().any(|b| b.target.is_none()));
    let printed = fixed.filter(|_| !listed && !breaks).and_then(|length| {
        let mut numbers = vec![Vec::new(); length];
        for c in chapters.iter() {
            numbers[c.at] = cleanup::edge_numbers(&c.text);
        }
        cleanup::printed_pages(&numbers)
    });
    let mut pages = Vec::new();
    for c in chapters {
        if let Some(printed) = &printed {
            c.text.insert(0, MARK);
            pages.push(printed[c.at]);
        }
        pages.extend(
            c.breaks
                .iter()
                .map(|b| (b.target.is_some() == listed).then_some(b.page)),
        );
    }
    cleanup::ordered_pages(pages)
}

/// The page list in the document `href` (relative to `dir`) that `read` finds in it. Empty if
/// there is none, or if it is broken: a link out of the archive, or one place with two numbers.
fn page_list<R: Read + Seek>(
    package: &mut Package<R>,
    dir: &str,
    href: &str,
    read: fn(&str) -> Vec<(String, String)>,
) -> Result<Targets> {
    let Ok(file) = resolve(dir, href) else {
        return Ok(Targets::new());
    };
    let Some(xml) = package.read(&file)? else {
        return Ok(Targets::new());
    };
    let base = file.rsplit_once('/').map_or("", |(base, _)| base);
    let mut targets = Targets::new();
    for (label, link) in read(&xml) {
        // `iv` and other numbers that are not decimal are skipped.
        let Some(page) = cleanup::page_number(&label) else {
            continue;
        };
        let (path, id) = link.split_once('#').unwrap_or((&link, ""));
        let path = match path {
            "" => file.clone(),
            path => match resolve(base, path) {
                Ok(path) => path,
                Err(_) => return Ok(Targets::new()),
            },
        };
        let earlier = targets
            .entry(path)
            .or_default()
            .insert(percent_decode(id), page);
        if earlier.is_some_and(|earlier| earlier != page) {
            return Ok(Targets::new());
        }
    }
    Ok(targets)
}

/// `(label, link)` of each entry of `<nav epub:type="page-list">`; none if the XML is broken.
fn nav_pages(xml: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    let (mut inside, mut link, mut label) = (false, None, String::new());
    let read = walk(xml, |item| match item {
        Item::Start(tag) if tag.name == "nav" => {
            let mut types = tag.attr("epub:type").unwrap_or("").split_whitespace();
            inside = types.any(|t| t == "page-list");
        }
        Item::Start(tag) if inside && tag.name == "a" => {
            link = tag.attr("href").map(str::to_owned);
            label.clear();
        }
        Item::Text(text) if link.is_some() => label.push_str(&text),
        Item::End(name) if name == "a" => {
            if let Some(link) = link.take() {
                found.push((std::mem::take(&mut label), link));
            }
        }
        Item::End(name) if name == "nav" => inside = false,
        _ => (),
    });
    if read.is_err() {
        found.clear();
    }
    found
}

/// `(label, link)` of each `pageTarget` of an NCX; none if the XML is broken.
fn ncx_pages(xml: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    // The target being read: its label and its link.
    let mut target: Option<(String, String)> = None;
    let mut in_label = false;
    let read = walk(xml, |item| match item {
        Item::Start(tag) if tag.name == "pageTarget" => target = Some(Default::default()),
        Item::Start(tag) if tag.name == "text" => in_label = true,
        Item::Start(tag) if tag.name == "content" => {
            if let (Some((_, link)), Some(src)) = (&mut target, tag.attr("src")) {
                *link = src.to_owned();
            }
        }
        Item::Text(text) if in_label => {
            if let Some((label, _)) = &mut target {
                label.push_str(&text);
            }
        }
        Item::End(name) if name == "text" => in_label = false,
        Item::End(name) if name == "pageTarget" => found.extend(target.take()),
        _ => (),
    });
    if read.is_err() {
        found.clear();
    }
    found
}

fn squash(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn same(a: &str, b: &str) -> bool {
    a.to_lowercase() == b.to_lowercase()
}

/// The last path segment without its extension.
fn file_name(path: &str) -> &str {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.rsplit_once('.').map_or(name, |(stem, _)| stem)
}

/// The chapters as one Markdown text. A page `<title>` that is not the book's own or its file
/// name, and is not repeated by other pages, becomes a `##` heading when the chapter has none:
/// reflowable books carry their chapter names there. Lines that repeat at the edges of most
/// chapters are removed. Fails with `TooLarge` rather than grow past `cap`.
fn assemble(chapters: Vec<(Option<String>, String)>, cap: u64) -> Result<String> {
    let (mut titles, mut texts): (Vec<_>, Vec<_>) = chapters.into_iter().unzip();
    let counts = titles.iter().flatten().fold(HashMap::new(), |mut m, t| {
        *m.entry(t.to_lowercase()).or_insert(0usize) += 1;
        m
    });
    cleanup::drop_running_lines(&mut texts);
    let mut out = String::new();
    // The page marks ahead of a chapter's text; those of a chapter without any go on.
    let mut marks = String::new();
    for (title, text) in titles.iter_mut().zip(&texts) {
        let body = text.trim_start_matches(|c: char| c == MARK || c.is_whitespace());
        marks.extend(text[..text.len() - body.len()].matches(MARK));
        let text = body.trim_end();
        if text.is_empty() {
            continue;
        }
        let heading = match title.take() {
            Some(t) if counts[&t.to_lowercase()] == 1 && !text.starts_with('#') => {
                format!(
                    "## {t}

"
                )
            }
            _ => String::new(),
        };
        let gap = if out.is_empty() { "" } else { "\n\n" };
        // A page starts ahead of the heading of its chapter.
        let after = if marks.is_empty() || heading.is_empty() {
            ""
        } else {
            "\n\n"
        };
        let marks = std::mem::take(&mut marks);
        super::notes::append_markdown(&mut out, &[gap, &marks, after, &heading, text], cap)?;
    }
    Ok(out)
}

/// `href` (percent-encoded, relative to `dir`) as an archive path. Absolute references and
/// anything climbing above the archive root are refused.
pub(super) fn resolve(dir: &str, href: &str) -> Result<String> {
    let href = percent_decode(href);
    if href.starts_with('/') || href.contains(['\\', '\0', ':']) {
        return Err(Error::InvalidDocument);
    }
    let mut parts: Vec<&str> = dir.split('/').filter(|p| !p.is_empty()).collect();
    for part in href.split('/') {
        match part {
            "" | "." => (),
            ".." => {
                parts.pop().ok_or(Error::InvalidDocument)?;
            }
            part => parts.push(part),
        }
    }
    Ok(parts.join("/"))
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = |b: u8| (b as char).to_digit(16);
        match (
            bytes[i],
            bytes.get(i + 1).and_then(|b| hex(*b)),
            bytes.get(i + 2).and_then(|b| hex(*b)),
        ) {
            (b'%', Some(h), Some(l)) => {
                out.push((h * 16 + l) as u8);
                i += 3;
            }
            (b, _, _) => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::super::office::tests::zip_of;
    use super::*;

    const CONTAINER: &str = r#"<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#;

    fn opf(items: &str, spine: &str) -> String {
        format!(
            r#"<package xmlns:dc="d"><metadata><dc:title>Биология &amp; жизнь</dc:title></metadata>
            <manifest>{items}</manifest><spine>{spine}</spine></package>"#
        )
    }

    fn xhtml(title: &str, body: &str) -> String {
        format!("<html><head><title>{title}</title></head><body>{body}</body></html>")
    }

    #[test]
    fn chapters_follow_the_spine_with_their_own_titles() {
        let manifest = r#"<item id="b" href="text/b%20two.xhtml" media-type="application/xhtml+xml"/>
            <item id="a" href="a.xhtml#top" media-type="application/xhtml+xml"/>
            <item id="c" href="c.xhtml" media-type="application/xhtml+xml"/>"#;
        let book = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            (
                "OEBPS/content.opf",
                &opf(
                    manifest,
                    r#"<itemref idref="a"/><itemref idref="b"/><itemref idref="gone"/><itemref idref="c"/>"#,
                ),
            ),
            ("OEBPS/a.xhtml", &xhtml("Глава 1", "<p>Первая.</p>")),
            (
                "OEBPS/text/b two.xhtml",
                &xhtml("Ignored", "<h1>Вторая</h1><p>Текст.</p>"),
            ),
        ]);
        let (_temp, lib, outcome) = import_file("книга.epub", &book);
        let note = note_of(&lib, &outcome);
        assert!(note.contains("title: Биология & жизнь") && note.contains("kind: epub"));
        assert!(
            note.ends_with("## Глава 1\n\nПервая.\n\n# Вторая\n\nТекст.")
                && !note.contains("Ignored"),
            "{note}"
        );
    }

    #[test]
    fn hrefs_cannot_leave_the_archive() {
        assert_eq!(resolve("OEBPS", "../x/a.html").as_deref(), Ok("x/a.html"));
        for bad in ["../../a.html", "/etc/passwd", "http://x/a", "a\\b"] {
            assert_eq!(resolve("OEBPS", bad), Err(Error::InvalidDocument), "{bad}");
        }
        let manifest = r#"<item id="a" href="../../evil.xhtml"/>"#;
        let book = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            (
                "OEBPS/content.opf",
                &opf(manifest, r#"<itemref idref="a"/>"#),
            ),
        ]);
        assert_eq!(failure("x.epub", &book), Error::InvalidDocument);
    }

    #[test]
    fn chapters_past_the_cap_are_refused_before_they_are_added() {
        let chapters = |parts: &[&str]| {
            parts
                .iter()
                .map(|s| (None, s.to_string()))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            assemble(chapters(&["12345", "12345"]), 12).unwrap(),
            "12345\n\n12345"
        );
        assert_eq!(
            assemble(chapters(&["12345", "123456"]), 12),
            Err(Error::TooLarge)
        );
    }

    fn book(pages: usize, page: impl Fn(usize) -> String) -> Vec<u8> {
        let items: String = (0..pages)
            .map(|i| format!(r#"<item id="p{i}" href="p{i}.xhtml"/>"#))
            .collect();
        let spine: String = (0..pages)
            .map(|i| format!(r#"<itemref idref="p{i}"/>"#))
            .collect();
        let opf = opf(&items, &spine);
        let pages: Vec<(String, String)> = (0..pages)
            .map(|i| (format!("OEBPS/p{i}.xhtml"), page(i)))
            .collect();
        let mut files = vec![
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", opf.as_str()),
        ];
        files.extend(pages.iter().map(|(n, c)| (n.as_str(), c.as_str())));
        zip_of(&files)
    }

    #[test]
    fn textbook_noise_is_removed_and_words_are_whole() {
        let epub = book(4, |i| {
            xhtml(
                "Физика 8",
                &format!(
                    "<p>Физика 8 сынып</p><p>Тема {t}: Паскаль-\nдың заңы.</p>\
                     <p>Спект- р света, северо-запад, Алтын-Орда.</p>\
                     <p>кине{shy}тика</p><p>Решение.</p><p>{}</p>",
                    i + 10,
                    t = "абвг".chars().nth(i).unwrap(),
                    shy = '\u{ad}'
                ),
            )
        });
        let (_temp, lib, outcome) = import_file("физика.epub", &epub);
        let note = note_of(&lib, &outcome);
        let body = note.split("---\n").last().unwrap();
        assert!(!body.contains("Физика 8") && !body.contains("##"), "{body}");
        assert!(!body.contains("10") && !body.contains("13"), "{body}");
        for kept in [
            "Паскальдың заңы.",
            "Спектр света, северо-запад, Алтын-Орда.",
            "кинетика",
            "Решение.",
        ] {
            assert_eq!(body.matches(kept).count(), 4, "{kept}: {body}");
        }
    }

    #[test]
    fn page_titles_survive_unless_they_are_noise() {
        let manifest = r#"<item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/>
            <item id="c" href="c.xhtml"/><item id="d" href="d.xhtml"/><item id="e" href="e.xhtml"/>"#;
        let spine = r#"<itemref idref="a"/><itemref idref="b"/><itemref idref="c"/><itemref idref="d"/><itemref idref="e"/>"#;
        let book = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", &opf(manifest, spine)),
            ("OEBPS/a.xhtml", &xhtml("Клетка", "<p>Про клетку.</p>")),
            ("OEBPS/b.xhtml", &xhtml("Ядро", "<p>Про ядро.</p>")),
            ("OEBPS/c.xhtml", &xhtml("Ядро", "<p>Ещё про ядро.</p>")),
            (
                "OEBPS/d.xhtml",
                &xhtml("Биология & жизнь", "<p>Про книгу.</p>"),
            ),
            ("OEBPS/e.xhtml", &xhtml("e", "<p>Про файл.</p>")),
        ]);
        let (_temp, lib, outcome) = import_file("b.epub", &book);
        let note = note_of(&lib, &outcome);
        let body = note.split("---\n").last().unwrap();
        assert_eq!(
            body,
            "## Клетка\n\nПро клетку.\n\nПро ядро.\n\nЕщё про ядро.\n\nПро книгу.\n\nПро файл."
        );
    }

    #[test]
    fn a_spine_of_endless_references_is_refused() {
        let manifest = r#"<item id="a" href="empty.xhtml"/>"#;
        let spine = r#"<itemref idref="a"/>"#.repeat(MAX_ENTRIES + 1);
        let book = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", &opf(manifest, &spine)),
            ("OEBPS/empty.xhtml", ""),
        ]);
        assert_eq!(failure("flood.epub", &book), Error::TooLarge);
        // Within the limit the same empty chapter is just a book without text.
        let spine = r#"<itemref idref="a"/>"#.repeat(3);
        let book = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", &opf(manifest, &spine)),
            ("OEBPS/empty.xhtml", ""),
        ]);
        assert_eq!(failure("few.epub", &book), Error::NoText);
    }

    #[test]
    fn a_book_over_the_old_input_cap_imports_when_its_text_is_small() {
        // Over 50 MiB of stored image bytes, written in chunks so the test stays light.
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("big.epub");
        let opf_text = opf(
            r#"<item id="a" href="a.xhtml"/>"#,
            r#"<itemref idref="a"/>"#,
        );
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        let stored = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        for (name, text) in [
            ("META-INF/container.xml", CONTAINER.to_owned()),
            ("OEBPS/content.opf", opf_text),
            ("OEBPS/a.xhtml", xhtml("t", "<p>Текст книги.</p>")),
        ] {
            zip.start_file(name, stored).unwrap();
            std::io::Write::write_all(&mut zip, text.as_bytes()).unwrap();
        }
        zip.start_file("OEBPS/cover.jpg", stored).unwrap();
        let chunk = vec![1u8; 1024 * 1024];
        for _ in 0..51 {
            std::io::Write::write_all(&mut zip, &chunk).unwrap();
        }
        zip.finish().unwrap();
        assert!(std::fs::metadata(&path).unwrap().len() > MAX_BYTES);
        let (_temp_lib, lib) = super::super::tests::setup();
        let outcome = lib.import(&[path]).unwrap().pop().unwrap().outcome;
        assert!(note_of(&lib, &outcome).ends_with("Текст книги."));
    }

    /// A book with a navigation document or NCX beside its chapters, named `c0.xhtml` on.
    fn paged_book(
        metadata: &str,
        list: Option<(&str, &str, &str)>,
        chapters: &[String],
    ) -> Vec<u8> {
        let mut items: String = (0..chapters.len())
            .map(|i| format!(r#"<item id="c{i}" href="c{i}.xhtml"/>"#))
            .collect();
        if let Some((_, attributes, _)) = list {
            items.push_str(&format!(r#"<item id="list" {attributes}/>"#));
        }
        let spine: String = (0..chapters.len())
            .map(|i| format!(r#"<itemref idref="c{i}"/>"#))
            .collect();
        let opf = format!(
            r#"<package><metadata><title>Физика</title>{metadata}</metadata>
            <manifest>{items}</manifest><spine>{spine}</spine></package>"#
        );
        let chapters: Vec<(String, String)> = chapters
            .iter()
            .enumerate()
            .map(|(i, body)| (format!("OEBPS/c{i}.xhtml"), xhtml("Физика", body)))
            .collect();
        let mut files = vec![
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", opf.as_str()),
        ];
        if let Some((name, _, text)) = list {
            files.push((name, text));
        }
        files.extend(chapters.iter().map(|(n, c)| (n.as_str(), c.as_str())));
        zip_of(&files)
    }

    /// The body of the note an EPUB is saved as.
    fn body_of(book: &[u8]) -> String {
        let (_temp, lib, outcome) = import_file("b.epub", book);
        let note = note_of(&lib, &outcome);
        note.splitn(3, "---\n").last().unwrap().to_owned()
    }

    const NAV: &str = r#"href="nav.xhtml" properties="nav""#;

    fn nav(links: &[(&str, &str)]) -> String {
        let links: String = links
            .iter()
            .map(|(label, href)| format!(r#"<li><a href="{href}">{label}</a></li>"#))
            .collect();
        format!(
            r##"<html xmlns:epub="e"><body><nav epub:type="toc"><a href="c0.xhtml#x">1</a></nav>
            <nav epub:type="page-list"><ol>{links}</ol></nav></body></html>"##
        )
    }

    fn two_chapters() -> [String; 2] {
        [
            r#"<h1 id="start">Движение</h1><p>Тело движется <a id="p8"/>равномерно.</p>"#.into(),
            "<p>Вторая глава.</p>".into(),
        ]
    }

    #[test]
    fn a_page_list_marks_its_pages_and_skips_roman_ones() {
        let list = nav(&[
            ("iii", "c0.xhtml"),
            ("7", "c0.xhtml#start"),
            ("8", "c0.xhtml#p8"),
            ("9", "c1.xhtml"),
        ]);
        let book = paged_book("", Some(("OEBPS/nav.xhtml", NAV, &list)), &two_chapters());
        assert_eq!(
            body_of(&book),
            "<!-- page 7 -->\n# Движение\n\nТело движется\n<!-- page 8 -->\nравномерно.\n\n<!-- page 9 -->\nВторая глава."
        );
    }

    #[test]
    fn an_ncx_page_list_serves_when_there_is_no_other() {
        let ncx = r##"<ncx><pageList><pageTarget value="3"><navLabel><text>3</text></navLabel>
            <content src="c0.xhtml#p8"/></pageTarget><pageTarget value="4"><navLabel><text>4</text></navLabel>
            <content src="c1.xhtml"/></pageTarget></pageList></ncx>"##;
        let book = paged_book(
            "",
            Some((
                "OEBPS/toc.ncx",
                r#"href="toc.ncx" media-type="application/x-dtbncx+xml""#,
                ncx,
            )),
            &two_chapters(),
        );
        assert_eq!(
            body_of(&book),
            "# Движение\n\nТело движется\n<!-- page 3 -->\nравномерно.\n\n<!-- page 4 -->\nВторая глава."
        );
    }

    #[test]
    fn page_break_elements_mark_pages_and_their_numbers_are_not_text() {
        let chapters = [
            r#"<span epub:type="pagebreak" title="12"/><p>Сила равна <span epub:type="pagebreak">13</span> массе.</p>
               <div role="doc-pagebreak" aria-label="14"></div><p>Фотоэф-<span epub:type="pagebreak" id="x" title="15"/> фект.</p>
               <hr epub:type="pagebreak" title="16"/><p>Конец.</p>"#
                .to_owned(),
        ];
        assert_eq!(
            body_of(&paged_book("", None, &chapters)),
            "<!-- page 12 -->\nСила равна\n<!-- page 13 -->\nмассе.\n\n<!-- page 14 -->\nФотоэффект.\n<!-- page 15 -->\n\n<!-- page 16 -->\nКонец."
        );
    }

    #[test]
    fn a_broken_page_list_gives_way_to_page_breaks_or_to_nothing() {
        // One of its pages is nowhere in the book.
        let list = nav(&[("7", "c0.xhtml#start"), ("8", "c0.xhtml#gone")]);
        let list = Some(("OEBPS/nav.xhtml", NAV, list.as_str()));
        assert_eq!(
            body_of(&paged_book("", list, &two_chapters())),
            "# Движение\n\nТело движется равномерно.\n\nВторая глава."
        );
        let chapters = [r#"<p>А.</p><span epub:type="pagebreak" title="2"/><p>Б.</p>"#.to_owned()];
        assert_eq!(
            body_of(&paged_book("", list, &chapters)),
            "А.\n\n<!-- page 2 -->\nБ."
        );
    }

    #[test]
    fn page_numbers_that_run_backwards_are_not_written() {
        let chapters = [r#"<p>А.</p><span epub:type="pagebreak" title="5"/><p>Б <span epub:type="pagebreak" title="4"/>В.</p>"#.to_owned()];
        assert_eq!(body_of(&paged_book("", None, &chapters)), "А.\n\nБ В.");
    }

    const FIXED: &str = r#"<meta property="rendition:layout">pre-paginated</meta>"#;

    /// One file per page; sheets from the third on print numbers from 1.
    fn sheets() -> Vec<String> {
        (1..=6)
            .map(|sheet| {
                let number = if sheet > 2 {
                    format!("<p>{}</p>", sheet - 2)
                } else {
                    String::new()
                };
                let word = ["один", "два", "три", "четыре", "пять", "шесть"][sheet - 1];
                format!("<p>Лист {word}.</p><p>а.</p><p>б.</p><p>в.</p><p>г.</p>{number}")
            })
            .collect()
    }

    #[test]
    fn a_book_of_one_file_per_page_is_numbered_like_a_pdf() {
        let body = body_of(&paged_book(FIXED, None, &sheets()));
        assert!(
            body.contains("<!-- page 1 -->\nЛист три.")
                && body.contains("<!-- page 4 -->\nЛист шесть."),
            "{body}"
        );
        assert!(body.starts_with("Лист один."), "{body}");
        assert_eq!(body.matches("<!-- page").count(), 4, "{body}");
    }

    #[test]
    fn a_page_of_a_fixed_layout_book_keeps_its_first_line() {
        for first in ["1.", "-", "&gt;"] {
            // Sheets without printed numbers, which running-line removal would take along.
            let mut sheets: Vec<String> = sheets()
                .iter()
                .map(|sheet| sheet[..sheet.find("<p>г.</p>").unwrap() + "<p>г.</p>".len()].into())
                .collect();
            sheets[3] = format!("<p>{first}</p>{}", sheets[3]);
            let body = body_of(&paged_book(FIXED, None, &sheets));
            let first = first.replace("&gt;", ">");
            assert!(
                body.contains(&format!(
                    "<!-- page 4 -->
{first}

Лист четыре."
                )),
                "{body}"
            );
        }
    }

    #[test]
    fn a_layout_given_to_one_item_does_not_number_the_book() {
        let one = FIXED.replace("<meta ", r##"<meta refines="#c0" "##);
        let body = body_of(&paged_book(&one, None, &sheets()));
        assert!(!body.contains("<!--"), "{body}");
    }

    #[test]
    fn a_reflowable_book_without_page_breaks_gets_no_markers() {
        let body = body_of(&paged_book("", None, &sheets()));
        assert!(!body.contains("<!--"), "{body}");
    }

    #[test]
    fn a_page_of_a_book_that_reads_like_a_marker_is_not_one() {
        let chapters = [r#"<p>Пример:</p><pre>&lt;!-- page 99 --&gt;</pre><span epub:type="pagebreak" title="2"/><p>Дальше.</p>"#.to_owned()];
        let (_temp, lib, outcome) = import_file("b.epub", &paged_book("", None, &chapters));
        let note = note_of(&lib, &outcome);
        assert!(note.contains("\\<!-- page 99 -->"), "{note}");
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        let hits = super::super::search::find(&db, "дальше", 5).unwrap();
        assert_eq!((hits[0].page, hits[0].page_end), (None, Some(2)));
    }

    #[test]
    fn broken_books_are_typed_errors() {
        assert_eq!(failure("x.epub", b"nope"), Error::InvalidDocument);
        let no_container = zip_of(&[("a", "b")]);
        assert_eq!(failure("x.epub", &no_container), Error::InvalidDocument);
        let empty = zip_of(&[
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", &opf("", "")),
        ]);
        assert_eq!(failure("x.epub", &empty), Error::NoText);
    }
}
