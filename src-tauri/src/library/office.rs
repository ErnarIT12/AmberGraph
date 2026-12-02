//! Shared reading of Office Open XML packages (DOCX, PPTX): a guarded ZIP and a small XML walker.
use super::{Error, Result};
use quick_xml::{events::Event, Reader, XmlVersion};
use std::io::{Cursor, Read, Seek};
use zip::ZipArchive;

/// Total uncompressed bytes read from one package (zip-bomb guard). Entries that are never
/// read, such as the images of a textbook, do not count against it.
const MAX_UNCOMPRESSED: u64 = 50 * 1024 * 1024;
/// Total size the entries of a package may declare, read or not. Real books are mostly images,
/// so this is far above `MAX_UNCOMPRESSED`; it only rejects absurd headers early.
const MAX_DECLARED: u64 = 4 * 1024 * 1024 * 1024;
pub(super) const MAX_ENTRIES: usize = 10_000;

pub(super) struct Package<R> {
    zip: ZipArchive<R>,
    budget: u64,
}

impl<'a> Package<Cursor<&'a [u8]>> {
    pub fn open(bytes: &'a [u8]) -> Result<Self> {
        Self::new(Cursor::new(bytes))
    }
}

impl<R: Read + Seek> Package<R> {
    /// A package read straight from `reader` (a file), so a big archive is never held in memory.
    pub fn new(reader: R) -> Result<Self> {
        Self::new_within(reader, MAX_DECLARED)
    }

    fn new_within(reader: R, max_declared: u64) -> Result<Self> {
        let mut zip = ZipArchive::new(reader).map_err(|_| Error::InvalidDocument)?;
        if zip.len() > MAX_ENTRIES {
            return Err(Error::TooLarge);
        }
        let mut declared = 0u64;
        for i in 0..zip.len() {
            let entry = zip.by_index_raw(i).map_err(|_| Error::InvalidDocument)?;
            declared = declared.saturating_add(entry.size());
        }
        if declared > max_declared {
            return Err(Error::TooLarge);
        }
        Ok(Self {
            zip,
            budget: MAX_UNCOMPRESSED,
        })
    }

    /// A missing entry is `None`. Headers can lie, so the real bytes are counted too. Every read
    /// costs at least one byte, so a list of references to empty entries cannot run for free.
    pub fn read(&mut self, name: &str) -> Result<Option<String>> {
        let entry = match self.zip.by_name(name) {
            Ok(entry) => entry,
            Err(zip::result::ZipError::FileNotFound) => return Ok(None),
            Err(_) => return Err(Error::InvalidDocument),
        };
        let mut bytes = Vec::new();
        entry
            .take(self.budget + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| Error::InvalidDocument)?;
        let cost = (bytes.len() as u64).max(1);
        if cost > self.budget {
            return Err(Error::TooLarge);
        }
        self.budget -= cost;
        String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| Error::InvalidDocument)
    }

    /// `dc:title` from docProps/core.xml; unreadable or empty counts as absent.
    pub fn title(&mut self) -> Option<String> {
        self.title_in("docProps/core.xml")
    }

    /// The first `title` element of the XML entry `name`.
    pub fn title_in(&mut self, name: &str) -> Option<String> {
        let xml = self.read(name).ok()??;
        let (mut inside, mut title) = (false, String::new());
        walk(&xml, |item| match item {
            Item::Start(tag) => inside = tag.name == "title",
            Item::End(_) => inside = false,
            Item::Text(text) if inside => title.push_str(&text),
            Item::Text(_) => (),
        })
        .ok()?;
        let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
        (!title.is_empty()).then_some(title)
    }
}

pub(super) struct Tag {
    /// Local element name without the namespace prefix.
    pub name: String,
    /// Attributes with their qualified keys, e.g. `w:val`.
    attrs: Vec<(String, String)>,
}

impl Tag {
    pub fn attr(&self, key: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.as_str())
    }
}

pub(super) enum Item {
    Start(Tag),
    End(String),
    Text(String),
}

/// Streams elements and text; entity references arrive as text. Malformed XML is an error.
pub(super) fn walk(xml: &str, mut visit: impl FnMut(Item)) -> Result<()> {
    let mut reader = Reader::from_str(xml);
    let bad = |_| Error::InvalidDocument;
    let tag = |e: &quick_xml::events::BytesStart| Tag {
        name: e.local_name().as_ref().to_owned(),
        attrs: e
            .attributes()
            .flatten()
            .filter_map(|a| {
                let value = a
                    .normalized_value(XmlVersion::Implicit1_0)
                    .ok()?
                    .into_owned();
                Some((a.key.as_ref().to_owned(), value))
            })
            .collect(),
    };
    let mut open = 0usize;
    loop {
        match reader.read_event().map_err(bad)? {
            Event::Start(e) => {
                open += 1;
                visit(Item::Start(tag(&e)))
            }
            Event::Empty(e) => {
                let tag = tag(&e);
                let name = tag.name.clone();
                visit(Item::Start(tag));
                visit(Item::End(name));
            }
            Event::End(e) => {
                open = open.saturating_sub(1);
                visit(Item::End(e.local_name().as_ref().to_owned()))
            }
            Event::Text(t) => visit(Item::Text(t.xml10_content().into_owned())),
            Event::GeneralRef(r) => {
                let text = match r.resolve_char_ref().map_err(bad)? {
                    Some(c) => c.to_string(),
                    None => match &*r {
                        "amp" => "&",
                        "lt" => "<",
                        "gt" => ">",
                        "quot" => "\"",
                        "apos" => "'",
                        _ => "",
                    }
                    .into(),
                };
                visit(Item::Text(text));
            }
            Event::CData(c) => visit(Item::Text(c.as_ref().to_owned())),
            Event::Eof if open == 0 => return Ok(()),
            Event::Eof => return Err(Error::InvalidDocument),
            _ => (),
        }
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use std::io::Write;
    use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

    /// A ZIP built in memory from (name, content) pairs.
    pub fn zip_of(entries: &[(&str, &str)]) -> Vec<u8> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for (name, content) in entries {
            zip.start_file(*name, options).unwrap();
            zip.write_all(content.as_bytes()).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    pub fn core_xml(title: &str) -> String {
        format!(
            r#"<?xml version="1.0"?><cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:title>{title}</dc:title></cp:coreProperties>"#
        )
    }

    #[test]
    fn rejects_non_zip_and_malformed_xml() {
        assert_eq!(
            Package::open(b"not a zip").err(),
            Some(Error::InvalidDocument)
        );
        assert_eq!(
            walk("<a><b></a>", |_| ()).err(),
            Some(Error::InvalidDocument)
        );
    }

    #[test]
    fn declared_size_and_entry_count_are_capped() {
        let bomb = zip_of(&[("word/document.xml", &"0".repeat(2 * 1024 * 1024))]);
        assert_eq!(
            Package::new_within(Cursor::new(&bomb[..]), 1024 * 1024).err(),
            Some(Error::TooLarge)
        );
        assert!(Package::new_within(Cursor::new(&bomb[..]), 2 * 1024 * 1024).is_ok());

        let names: Vec<String> = (0..=MAX_ENTRIES).map(|i| format!("f{i}")).collect();
        let entries: Vec<(&str, &str)> = names.iter().map(|n| (n.as_str(), "")).collect();
        assert_eq!(
            Package::open(&zip_of(&entries)).err(),
            Some(Error::TooLarge)
        );
    }

    #[test]
    fn a_big_entry_opens_but_cannot_be_read_past_the_budget() {
        let bomb = zip_of(&[("a", &"0".repeat(51 * 1024 * 1024))]);
        assert!(bomb.len() < 1024 * 1024, "the bomb compresses well");
        let mut package = Package::open(&bomb).unwrap();
        assert_eq!(package.read("a"), Err(Error::TooLarge));
    }

    #[test]
    fn every_read_costs_at_least_one_byte() {
        let bytes = zip_of(&[("empty", "")]);
        let mut package = Package::open(&bytes).unwrap();
        for _ in 0..3 {
            assert_eq!(package.read("empty"), Ok(Some(String::new())));
        }
        assert_eq!(package.budget, MAX_UNCOMPRESSED - 3);
        package.budget = 2;
        assert_eq!(package.read("empty"), Ok(Some(String::new())));
        assert_eq!(package.read("empty"), Ok(Some(String::new())));
        assert_eq!(package.read("empty"), Err(Error::TooLarge));
    }

    #[test]
    fn a_lying_size_header_is_not_trusted() {
        let mut bytes = zip_of(&[("a", &"0".repeat(51 * 1024 * 1024))]);
        // Central directory entry: signature, then the uncompressed size 24 bytes in.
        let at = bytes.windows(4).rposition(|w| w == b"PK\x01\x02").unwrap() + 24;
        bytes[at..at + 4].copy_from_slice(&100u32.to_le_bytes());
        let mut package = Package::open(&bytes).unwrap();
        assert!(package.read("a").is_err());
        assert_eq!(package.read("missing"), Ok(None));
    }

    #[test]
    fn title_comes_from_core_properties_and_entities_decode() {
        let bytes = zip_of(&[("docProps/core.xml", &core_xml("Tom &amp; Jerry &#x41;"))]);
        assert_eq!(
            Package::open(&bytes).unwrap().title().as_deref(),
            Some("Tom & Jerry A")
        );
        let bytes = zip_of(&[("docProps/core.xml", &core_xml("  "))]);
        assert_eq!(Package::open(&bytes).unwrap().title(), None);
    }
}
