//! PowerPoint presentations to Markdown: one section per slide, speaker notes as a quote.
use super::notes::{append_markdown, MAX_BYTES};
use super::office::{walk, Item, Package};
use super::{Error, Result};

/// Returns the presentation title (if the file has one) and its Markdown.
pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    extract_with_limit(bytes, MAX_BYTES)
}

fn extract_with_limit(bytes: &[u8], cap: u64) -> Result<(Option<String>, String)> {
    let mut package = Package::open(bytes)?;
    let mut read = |name: &str| package.read(name)?.ok_or(Error::InvalidDocument);
    let presentation = read("ppt/presentation.xml")?;
    let rels = relationships(&read("ppt/_rels/presentation.xml.rels")?)?;
    let mut slides = Vec::new();
    walk(&presentation, |item| {
        if let Item::Start(tag) = item {
            if let Some(id) = tag.attr("r:id").filter(|_| tag.name == "sldId") {
                slides.push(id.to_owned());
            }
        }
    })?;
    let (mut out, mut any_text) = (String::new(), false);
    for (n, id) in slides.iter().enumerate() {
        let (_, path) = rels
            .iter()
            .find(|(rel, _)| rel == id)
            .ok_or(Error::InvalidDocument)?;
        let path = resolve("ppt", path);
        let paragraphs = paragraphs(&read(&path)?, |ph| {
            !matches!(ph, Some("sldNum" | "ftr" | "dt"))
        })?;
        any_text |= !paragraphs.is_empty();
        let gap = if out.is_empty() { "" } else { "\n\n" };
        append_markdown(&mut out, &[gap, &format!("## Slide {}", n + 1)], cap)?;
        for paragraph in paragraphs {
            append_markdown(&mut out, &["\n\n", &paragraph], cap)?;
        }
        if let Some(notes) = notes_of(&mut read, &path)? {
            append_markdown(&mut out, &["\n\n> Notes: ", &notes], cap)?;
        }
    }
    if !any_text {
        return Err(Error::NoText);
    }
    Ok((package.title(), out))
}

/// Speaker notes of one slide, found through the slide's own relationships.
fn notes_of(read: &mut impl FnMut(&str) -> Result<String>, slide: &str) -> Result<Option<String>> {
    let (dir, file) = slide.rsplit_once('/').ok_or(Error::InvalidDocument)?;
    let Ok(rels) = read(&format!("{dir}/_rels/{file}.rels")) else {
        return Ok(None);
    };
    let Some((_, target)) = relationships(&rels)?
        .into_iter()
        .find(|(_, target)| target.contains("notesSlide"))
    else {
        return Ok(None);
    };
    let notes = paragraphs(&read(&resolve(dir, &target))?, |ph| ph == Some("body"))?;
    Ok((!notes.is_empty()).then(|| notes.join(" ")))
}

/// (Id, Target) of every relationship.
fn relationships(xml: &str) -> Result<Vec<(String, String)>> {
    let mut found = Vec::new();
    walk(xml, |item| {
        if let Item::Start(tag) = item {
            if let (Some(id), Some(target)) = (tag.attr("Id"), tag.attr("Target")) {
                found.push((id.to_owned(), target.to_owned()));
            }
        }
    })?;
    Ok(found)
}

/// Resolves a relationship target against the folder of the part that owns it.
fn resolve(dir: &str, target: &str) -> String {
    let mut parts: Vec<&str> = match target.strip_prefix('/') {
        Some(_) => Vec::new(),
        None => dir.split('/').collect(),
    };
    for part in target.trim_start_matches('/').split('/') {
        match part {
            ".." => {
                parts.pop();
            }
            "." | "" => (),
            part => parts.push(part),
        }
    }
    parts.join("/")
}

/// Non-empty paragraphs in document order, from shapes whose placeholder type passes `keep`.
fn paragraphs(xml: &str, keep: impl Fn(Option<&str>) -> bool) -> Result<Vec<String>> {
    let (mut found, mut para) = (Vec::new(), None::<String>);
    let (mut placeholder, mut in_text) = (None::<String>, false);
    walk(xml, |item| match item {
        Item::Start(tag) => match tag.name.as_str() {
            "sp" => placeholder = None,
            "ph" => placeholder = Some(tag.attr("type").unwrap_or("obj").to_owned()),
            "p" => para = Some(String::new()),
            "t" => in_text = true,
            "br" => para.iter_mut().for_each(|p| p.push(' ')),
            _ => (),
        },
        Item::Text(text) if in_text => para.iter_mut().for_each(|p| p.push_str(&text)),
        Item::Text(_) => (),
        Item::End(name) => match name.as_str() {
            "t" => in_text = false,
            "p" => {
                let text = para.take().unwrap_or_default();
                let text = text.trim();
                if !text.is_empty() && keep(placeholder.as_deref()) {
                    found.push(text.to_owned());
                }
            }
            "sp" => placeholder = None,
            _ => (),
        },
    })?;
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::super::office::tests::{core_xml, zip_of};
    use super::super::{index, notes::Outcome, search, tests::*};
    use super::*;

    const NS: &str = r#"xmlns:a="a" xmlns:p="p" xmlns:r="r""#;

    fn shape(ph: &str, paragraphs: &[&str]) -> String {
        let ph = if ph.is_empty() {
            String::new()
        } else {
            format!(r#"<p:nvSpPr><p:nvPr><p:ph type="{ph}"/></p:nvPr></p:nvSpPr>"#)
        };
        let body: String = paragraphs
            .iter()
            .map(|t| format!("<a:p><a:r><a:t>{t}</a:t></a:r></a:p>"))
            .collect();
        format!("<p:sp>{ph}<p:txBody>{body}</p:txBody></p:sp>")
    }
    fn part(root: &str, shapes: &[String]) -> String {
        format!(
            "<p:{root} {NS}><p:cSld><p:spTree>{}</p:spTree></p:cSld></p:{root}>",
            shapes.concat()
        )
    }
    fn rels(items: &[(&str, &str)]) -> String {
        let items: String = items
            .iter()
            .map(|(id, target)| format!(r#"<Relationship Id="{id}" Target="{target}"/>"#))
            .collect();
        format!("<Relationships>{items}</Relationships>")
    }

    /// Two slides listed in reverse file order, the second with speaker notes.
    fn deck() -> Vec<u8> {
        let order = format!(
            r#"<p:presentation {NS}><p:sldIdLst><p:sldId id="256" r:id="rId7"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst></p:presentation>"#
        );
        let first = part(
            "sld",
            &[
                shape("title", &["Клетка"]),
                shape("", &["Ядро &amp; мембрана", "Органоиды"]),
                shape("sldNum", &["1"]),
            ],
        );
        let second = part("sld", &[shape("", &["Митоз"])]);
        let notes = part(
            "notes",
            &[
                shape("sldImg", &["picture"]),
                shape("body", &["Рассказать", "про фазы"]),
            ],
        );
        zip_of(&[
            ("ppt/presentation.xml", &order),
            (
                "ppt/_rels/presentation.xml.rels",
                &rels(&[
                    ("rId3", "slides/slide1.xml"),
                    ("rId7", "/ppt/slides/slide2.xml"),
                ]),
            ),
            ("ppt/slides/slide2.xml", &first),
            ("ppt/slides/slide1.xml", &second),
            (
                "ppt/slides/_rels/slide1.xml.rels",
                &rels(&[("rId1", "../notesSlides/notesSlide1.xml")]),
            ),
            ("ppt/notesSlides/notesSlide1.xml", &notes),
            ("docProps/core.xml", &core_xml("Биология")),
        ])
    }

    #[test]
    fn slides_follow_presentation_order_with_notes() {
        let (title, text) = extract(&deck()).unwrap();
        assert_eq!(title.as_deref(), Some("Биология"));
        assert_eq!(
            text,
            "## Slide 1\n\nКлетка\n\nЯдро & мембрана\n\nОрганоиды\n\n## Slide 2\n\nМитоз\n\n> Notes: Рассказать про фазы"
        );
    }

    #[test]
    fn caps_the_combined_markdown_including_formatting() {
        let bytes = deck();
        let output = extract(&bytes).unwrap();
        let size = output.1.len() as u64;
        assert_eq!(extract_with_limit(&bytes, size).unwrap(), output);
        assert_eq!(extract_with_limit(&bytes, size - 1), Err(Error::TooLarge));
    }

    #[test]
    fn resolves_relative_and_absolute_targets() {
        assert_eq!(resolve("ppt", "slides/s.xml"), "ppt/slides/s.xml");
        assert_eq!(
            resolve("ppt/slides", "../notesSlides/n.xml"),
            "ppt/notesSlides/n.xml"
        );
        assert_eq!(resolve("ppt", "/ppt/slides/s.xml"), "ppt/slides/s.xml");
    }

    #[test]
    fn broken_decks_are_typed_errors() {
        let empty = part("sld", &[shape("sldNum", &["1"])]);
        let order = format!(r#"<p:presentation {NS}><p:sldId r:id="rId1"/></p:presentation>"#);
        let files = |slide: &str| {
            zip_of(&[
                ("ppt/presentation.xml", &order),
                (
                    "ppt/_rels/presentation.xml.rels",
                    &rels(&[("rId1", "slides/slide1.xml")]),
                ),
                ("ppt/slides/slide1.xml", slide),
            ])
        };
        assert_eq!(extract(&files(&empty)).err(), Some(Error::NoText));
        assert_eq!(
            extract(&files("<p:sld><a:p>")).err(),
            Some(Error::InvalidDocument)
        );
        assert_eq!(
            extract(&zip_of(&[("x", "y")])).err(),
            Some(Error::InvalidDocument)
        );
        let dangling = zip_of(&[
            ("ppt/presentation.xml", &order),
            ("ppt/_rels/presentation.xml.rels", &rels(&[])),
        ]);
        assert_eq!(extract(&dangling).err(), Some(Error::InvalidDocument));
    }

    #[test]
    fn import_stores_a_pptx_note_that_search_finds() {
        let (temp, lib) = setup();
        let file = write(temp.path(), "deck.pptx", &deck());
        let results = lib.import(&[file]).unwrap();
        assert!(matches!(results[0].outcome, Outcome::Imported { .. }));
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        let docs = index::list(&db).unwrap();
        assert_eq!(
            (docs[0].title.as_str(), docs[0].kind.as_str()),
            ("Биология", "pptx")
        );
        assert_eq!(search::find(&db, "органоиды", 5).unwrap().len(), 1);
    }
}
