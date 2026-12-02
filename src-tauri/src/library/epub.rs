//! EPUB books to Markdown: the spine's chapters in reading order.
use super::office::{walk, Item, Package, MAX_ENTRIES};
use super::{cleanup, html, notes::MAX_BYTES, Error, Result};
use std::collections::HashMap;
use std::fs::File;
use std::io::BufReader;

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
    let (mut title, mut in_title) = (String::new(), false);
    walk(&opf, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "item" => {
                if let (Some(id), Some(href)) = (tag.attr("id"), tag.attr("href")) {
                    manifest.insert(id.to_owned(), href.to_owned());
                }
            }
            "itemref" => spine.extend(tag.attr("idref").map(str::to_owned)),
            "title" => in_title = title.is_empty(),
            _ => (),
        },
        Item::End(name) if name == "title" => in_title = false,
        Item::Text(text) if in_title => title.push_str(&text),
        _ => (),
    })?;
    // A package has few entries, so a longer spine only repeats them.
    if spine.len() > MAX_ENTRIES {
        return Err(Error::TooLarge);
    }
    let title = squash(&title);

    let mut chapters = Vec::new();
    let mut size = 0u64;
    for idref in spine {
        let Some(href) = manifest.get(&idref) else {
            continue;
        };
        // A chapter that escapes the archive makes the whole book untrustworthy.
        let href = href.split('#').next().unwrap_or("");
        let path = resolve(dir, href)?;
        let Some(xhtml) = package.read(&path)? else {
            continue;
        };
        let (page_title, text) = html::to_markdown(&xhtml)?;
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
        chapters.push((page_title, cleanup::join_words(&text)));
    }
    let out = assemble(chapters, MAX_BYTES)?;
    Ok(((!title.is_empty()).then_some(title), out))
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
    for (title, text) in titles.iter_mut().zip(&texts) {
        let text = text.trim();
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
        let gap = if out.is_empty() {
            ""
        } else {
            "

"
        };
        super::notes::append_markdown(&mut out, &[gap, &heading, text], cap)?;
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
