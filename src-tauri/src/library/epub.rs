//! EPUB books to Markdown: the spine's chapters in reading order.
use super::office::{walk, Item, Package};
use super::{html, notes::MAX_BYTES, Error, Result};
use std::collections::HashMap;

/// Returns the book title (if the OPF has one) and the chapters as Markdown.
pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    let mut package = Package::open(bytes)?;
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

    let mut out = String::new();
    for idref in spine {
        let Some(href) = manifest.get(&idref) else {
            continue;
        };
        // A chapter that escapes the archive makes the whole book untrustworthy.
        let path = resolve(dir, href.split('#').next().unwrap_or(""))?;
        let Some(xhtml) = package.read(&path)? else {
            continue;
        };
        let (chapter_title, text) = html::to_markdown(&xhtml)?;
        if text.is_empty() {
            continue;
        }
        append(&mut out, chapter_title, &text, MAX_BYTES)?;
    }
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    Ok(((!title.is_empty()).then_some(title), out))
}

/// Adds a chapter, checking the size first so `out` never grows past `cap`.
fn append(out: &mut String, title: Option<String>, text: &str, cap: u64) -> Result<()> {
    let heading = match title {
        Some(t) if !text.starts_with('#') => format!("## {t}\n\n"),
        _ => String::new(),
    };
    let gap = if out.is_empty() { 0 } else { 2 };
    if (out.len() + gap + heading.len() + text.len()) as u64 > cap {
        return Err(Error::TooLarge);
    }
    out.push_str(&"\n".repeat(gap));
    out.push_str(&heading);
    out.push_str(text);
    Ok(())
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
    fn chapters_follow_the_spine_with_headings() {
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
            note.ends_with("## Глава 1\n\nПервая.\n\n# Вторая\n\nТекст."),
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
        let mut out = String::new();
        append(&mut out, None, "12345", 12).unwrap();
        assert_eq!(
            append(&mut out, Some("T".into()), "x", 12),
            Err(Error::TooLarge)
        );
        assert_eq!(out, "12345");
        append(&mut out, None, "123456", 12).unwrap_err();
        append(&mut out, None, "12345", 12).unwrap();
        assert_eq!(out, "12345\n\n12345");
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
