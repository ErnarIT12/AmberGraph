//! Readable Markdown from a web page: the article or main part, without page chrome. For a
//! chapter of a book it also notes where printed pages start.
use super::cleanup::{self, MARK};
use super::{Error, Result};
use dom_query::{Document, NodeData, NodeRef};
use std::borrow::Cow;
use std::collections::HashMap;

/// Deeper nesting is cut off: the parser slows down quadratically and the renderer recurses.
const MAX_DEPTH: usize = 200;
/// Nested list levels that still indent; deeper ones would multiply the output size.
const MAX_INDENT: usize = 8;
/// Never nest (void) or close themselves, so they do not count as open.
const FLAT: [&str; 29] = [
    "br", "hr", "img", "input", "meta", "link", "area", "base", "col", "embed", "source", "track",
    "wbr", "param", "p", "li", "dt", "dd", "tr", "td", "th", "thead", "tbody", "tfoot", "option",
    "optgroup", "colgroup", "rt", "rp",
];
/// Elements that HTML knows to be empty.
const VOID: [&str; 15] = [
    "area", "base", "br", "col", "embed", "hr", "img", "input", "keygen", "link", "meta", "param",
    "source", "track", "wbr",
];
/// Their content is text, never elements.
const RAW: [&str; 7] = [
    "script", "style", "textarea", "title", "xmp", "iframe", "noembed",
];

/// Where `needle` next stands from `from` on, in any case of its ASCII letters.
fn find_ignoring_case(bytes: &[u8], from: usize, needle: &str) -> Option<usize> {
    bytes[from..]
        .windows(needle.len())
        .position(|w| w.eq_ignore_ascii_case(needle.as_bytes()))
        .map(|p| from + p)
}

/// Where the tag whose attributes start at `from` ends: at the first `>` outside quotes.
fn tag_end(bytes: &[u8], from: usize) -> Option<usize> {
    let mut quote = None;
    bytes[from..]
        .iter()
        .position(|&c| {
            match quote {
                None if c == b'>' => return true,
                None if matches!(c, b'"' | b'\'') => quote = Some(c),
                Some(q) if q == c => quote = None,
                _ => (),
            }
            false
        })
        .map(|p| from + p)
}

/// The longest prefix of `html` whose elements nest at most `MAX_DEPTH` deep, found by scanning
/// the tags the way the parser would open and close them. Stray end tags close nothing.
fn shallow(html: &str) -> &str {
    let (bytes, mut i) = (html.as_bytes(), 0);
    let mut open: Vec<String> = Vec::new();
    let mut unclosed: Vec<String> = Vec::new();
    let after = |from, needle: &str| find_ignoring_case(bytes, from, needle);
    while let Some(lt) = html[i..].find('<') {
        let at = i + lt;
        let rest = &bytes[at + 1..];
        i = at + 1;
        if rest.starts_with(b"!--") {
            match after(at + 4, "-->") {
                Some(end) => i = end + 3,
                None => break,
            }
            continue;
        }
        let closing = rest.first() == Some(&b'/');
        let start = at + 1 + usize::from(closing);
        let len = bytes[start.min(bytes.len())..]
            .iter()
            .take_while(|b| b.is_ascii_alphanumeric() || **b == b'-')
            .count();
        if len == 0 || !bytes[start].is_ascii_alphabetic() {
            continue;
        }
        let name = &html[start..start + len];
        // Skip the attributes.
        i = tag_end(bytes, start + len).map_or(bytes.len(), |end| end + 1);
        let lower = name.to_ascii_lowercase();
        if closing {
            if let Some(from) = open.iter().rposition(|n| *n == lower) {
                open.truncate(from);
            }
        } else if RAW.contains(&lower.as_str()) {
            match after(i, &format!("</{lower}")) {
                Some(end) => i = end,
                None => break, // the rest of the page is text
            }
        } else if let Some(end) = Some(lower.as_str())
            .filter(|n| matches!(*n, "svg" | "math") && !unclosed.iter().any(|u| u == n))
            .and_then(|n| {
                let end = after(i, &format!("</{n}"));
                if end.is_none() {
                    unclosed.push(n.to_owned()); // do not search to the end again
                }
                end
            })
        {
            i = end; // drawings are dropped anyway; their self-closing tags must not count
        } else if !FLAT.contains(&lower.as_str()) {
            if open.len() >= MAX_DEPTH {
                return &html[..at];
            }
            open.push(lower);
        }
    }
    html
}

/// Longest text of a page-break element that can be the label of its page.
const MAX_LABEL_CHARS: usize = 12;
/// How many nodes and characters of a page-break element are read in search of that label.
const MAX_LABEL_SCAN: usize = 64;

/// A place in a chapter where a printed page starts.
pub(super) struct Break {
    pub page: u32,
    /// The id the book's page list points at (empty: the chapter itself); `None` for a
    /// page-break element.
    pub target: Option<String>,
}

/// A chapter with a `MARK` in its text for each of its `breaks`, in the same order.
pub(super) struct Paged {
    pub title: Option<String>,
    pub text: String,
    pub breaks: Vec<Break>,
}

/// Elements that never carry reading content.
const DROP: [&str; 14] = [
    "script", "style", "noscript", "template", "head", "nav", "aside", "form", "footer", "svg",
    "iframe", "button", "select", "textarea",
];
const BLOCKS: [&str; 20] = [
    "p",
    "div",
    "section",
    "article",
    "main",
    "header",
    "blockquote",
    "figure",
    "figcaption",
    "dl",
    "dt",
    "dd",
    "table",
    "thead",
    "tbody",
    "tr",
    "address",
    "details",
    "summary",
    "hr",
];

struct Out<'a> {
    /// The most bytes of Markdown to build; `over` is set when a block would not fit.
    cap: u64,
    over: bool,
    text: String,
    line: String,
    /// One entry per open list: the next number for `ol`, `None` for `ul`.
    lists: Vec<Option<usize>>,
    /// The character before the page marks that end the line.
    before_marks: Option<char>,
    /// Marker of the list item being written; it goes before the item's first line.
    item: String,
    /// The ids of a book chapter that its page list points at, to look for page starts;
    /// `None` for a page that has none.
    targets: Option<&'a HashMap<String, u32>>,
    breaks: Vec<Break>,
}

/// Text without the character that page breaks are noted with.
fn unmarked(s: &str) -> Cow<'_, str> {
    if s.contains(MARK) {
        s.replace(MARK, "").into()
    } else {
        s.into()
    }
}

fn has_token(node: &NodeRef, attr: &str, token: &str) -> bool {
    node.attr(attr)
        .is_some_and(|value| value.split_whitespace().any(|t| t == token))
}

impl<'a> Out<'a> {
    fn new(cap: u64, targets: Option<&'a HashMap<String, u32>>) -> Self {
        Self {
            cap,
            over: false,
            text: String::new(),
            line: String::new(),
            lists: Vec::new(),
            before_marks: None,
            item: String::new(),
            targets,
            breaks: Vec::new(),
        }
    }

    fn mark(&mut self, page: u32, target: Option<&str>) {
        if !self.line.ends_with(MARK) {
            self.before_marks = self.line.chars().next_back();
        }
        self.line.push(MARK);
        self.breaks.push(Break {
            page,
            target: target.map(str::to_owned),
        });
    }

    /// Notes the page that starts at an element with an id the page list points at.
    fn listed(&mut self, node: &NodeRef) {
        if let (Some(targets), Some(id)) = (self.targets, node.attr("id")) {
            if let Some(&page) = targets.get(&*id) {
                self.mark(page, Some(&id));
            }
        }
    }

    /// Notes the pages that start at an element of a book. True when the element is a page
    /// break that holds nothing but the label of its page, which is not prose.
    fn page_start(&mut self, node: &NodeRef) -> bool {
        if self.targets.is_none() {
            return false;
        }
        self.listed(node);
        if !has_token(node, "epub:type", "pagebreak") && !has_token(node, "role", "doc-pagebreak") {
            return false;
        }
        let names = [node.attr("title"), node.attr("aria-label")];
        let names: Vec<&str> = names.iter().flatten().map(|name| &**name).collect();
        let label = label_text(node).filter(|text| is_page_label(text, &names));
        let page = names
            .iter()
            .find_map(|name| cleanup::page_number(name))
            .or_else(|| {
                let text = label.as_deref()?;
                cleanup::page_number(text).or_else(|| cleanup::edge_number(text))
            });
        if let Some(page) = page {
            self.mark(page, None);
        }
        if label.is_some() {
            // The element is small, and the page list may point inside it.
            for inner in node.descendants_it() {
                self.listed(&inner);
            }
        }
        label.is_some()
    }

    /// Appends one block unless the budget is spent.
    fn append(&mut self, parts: &[&str]) {
        if !self.over {
            self.over = super::notes::append_markdown(&mut self.text, parts, self.cap).is_err();
        }
    }

    /// The last character of the line, page marks aside.
    fn last(&self) -> Option<char> {
        if self.line.ends_with(MARK) {
            self.before_marks
        } else {
            self.line.chars().next_back()
        }
    }

    fn inline(&mut self, s: &str) {
        let s = unmarked(s);
        for word in s.split_whitespace() {
            if self.last().is_some_and(|c| c != ' ' && c != '\n') {
                self.line.push(' ');
            }
            self.line.push_str(word);
        }
        // Whitespace between two inline elements still separates words.
        if s.ends_with(char::is_whitespace) && self.last().is_some_and(|c| c != ' ') {
            self.line.push(' ');
        }
    }

    /// Ends the current line as a block; `gap` is what follows it.
    fn flush(&mut self, prefix: &str, gap: &str) {
        let line = std::mem::take(&mut self.line);
        let line = line.trim();
        let item = std::mem::take(&mut self.item);
        // Stop building at the budget; the caller then refuses the page as too large.
        if line.is_empty() {
        } else if line.chars().all(|c| c == MARK || c.is_whitespace()) {
            self.append(&[line, gap]); // page marks alone make no heading, quote or list item
        } else {
            self.append(&[&item, prefix, line, gap]);
        }
    }

    fn gap(&self) -> &'static str {
        if self.lists.is_empty() {
            "\n\n"
        } else {
            "\n"
        }
    }

    fn render(&mut self, node: &NodeRef, depth: usize) {
        if node.is_text() {
            self.inline(&node.text());
            return;
        }
        if depth > MAX_DEPTH + 8 {
            return; // html and body wrap the cut-off document
        }
        let Some(name) = node.node_name() else {
            return self.children(node, depth); // the document itself
        };
        let name = &*name;
        if self.page_start(node) {
            return;
        }
        if DROP.contains(&name) || node.has_attr("hidden") {
            return;
        }
        match name {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                self.flush("", "\n\n");
                self.children(node, depth);
                let level = usize::from(name.as_bytes()[1] - b'0');
                self.flush(&format!("{} ", "#".repeat(level)), "\n\n");
            }
            "ul" | "ol" => {
                self.flush("", self.gap());
                self.lists.push((name == "ol").then_some(1));
                self.children(node, depth);
                self.lists.pop();
                if self.lists.is_empty() {
                    self.text.push('\n');
                }
            }
            "li" => {
                self.flush("", self.gap());
                let indent = "  ".repeat(self.lists.len().saturating_sub(1).min(MAX_INDENT));
                let marker = match self.lists.last_mut() {
                    Some(Some(n)) => {
                        *n += 1;
                        format!("{}. ", *n - 1)
                    }
                    _ => "- ".to_owned(),
                };
                self.item = format!("{indent}{marker}");
                self.children(node, depth);
                self.flush("", "\n");
                self.item.clear();
            }
            "pre" => {
                self.flush("", "\n\n");
                let code = visible_text(node, depth);
                self.append(&["```\n", code.trim_matches('\n'), "\n```\n\n"]);
            }
            "code" => self.inline(&format!("`{}`", visible_text(node, depth).trim())),
            "br" => {
                self.line.truncate(self.line.trim_end().len());
                self.line.push('\n');
            }
            "td" | "th" => {
                if self.last().is_some() {
                    self.line.push_str(" | ");
                }
                self.children(node, depth);
            }
            "blockquote" => {
                self.flush("", "\n\n");
                self.children(node, depth);
                self.flush("> ", "\n\n");
            }
            _ if BLOCKS.contains(&name) => {
                self.flush("", "\n\n");
                self.children(node, depth);
                self.flush("", "\n\n");
            }
            _ => self.children(node, depth),
        }
    }

    fn children(&mut self, node: &NodeRef, depth: usize) {
        for child in node.children_it(false) {
            self.render(&child, depth + 1);
        }
    }
}

/// Text with its whitespace, minus what the renderer would drop (scripts, hidden parts, chrome).
fn visible_text(node: &NodeRef, depth: usize) -> String {
    if node.is_text() {
        return unmarked(&node.text()).into_owned();
    }
    let name = node.node_name();
    if depth > MAX_DEPTH + 8
        || name.as_deref().is_some_and(|n| DROP.contains(&n))
        || node.has_attr("hidden")
    {
        return String::new();
    }
    if name.as_deref() == Some("br") {
        return "\n".into();
    }
    node.children_it(false)
        .map(|child| visible_text(&child, depth + 1))
        .collect()
}

/// The trimmed text of a page-break element, if it is short enough to be the label of a page.
/// The element is read no further than its first few nodes and characters.
fn label_text(node: &NodeRef) -> Option<String> {
    let (mut text, mut left) = (String::new(), MAX_LABEL_SCAN);
    for inner in node.descendants_it() {
        left = left.checked_sub(1)?;
        let whole = inner.query_or(true, |n| match &n.data {
            NodeData::Text { contents } => contents.chars().all(|c| {
                let room = left > 0;
                if room {
                    left -= 1;
                    text.push(c);
                }
                room
            }),
            _ => true,
        });
        if !whole {
            return None;
        }
    }
    let text = unmarked(text.trim()).into_owned();
    (text.chars().count() <= MAX_LABEL_CHARS).then_some(text)
}

/// Whether the text of a page break only names its page: nothing, a number, a Roman numeral,
/// or the number that `title` or `aria-label` give the page.
fn is_page_label(text: &str, names: &[&str]) -> bool {
    text.bytes().all(|b| b.is_ascii_digit())
        || cleanup::edge_number(text).is_some()
        || is_roman(text)
        || names.iter().any(|name| {
            name.split_whitespace()
                .any(|word| word == text && word.contains(|c: char| c.is_ascii_digit()))
        })
}

/// A Roman numeral below 4000, all in capitals or all in small letters.
fn is_roman(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    if lower != text && text.to_ascii_uppercase() != text {
        return false;
    }
    let mut rest = lower.as_str();
    let mut take = |digit: &str| {
        let found = rest.strip_prefix(digit);
        rest = found.unwrap_or(rest);
        found.is_some()
    };
    for _ in 0..3 {
        take("m");
    }
    for [nine, four, five, one] in [
        ["cm", "cd", "d", "c"],
        ["xc", "xl", "l", "x"],
        ["ix", "iv", "v", "i"],
    ] {
        if !take(nine) && !take(four) {
            take(five);
            for _ in 0..3 {
                take(one);
            }
        }
    }
    !text.is_empty() && rest.is_empty()
}

/// XHTML closes any element within its tag. The HTML parser ignores that for all but the
/// elements it knows to be empty, and would put all that follows inside: each such element gets
/// a closing tag of its own, in one pass over the tags.
fn close_empty(xhtml: &str) -> Cow<'_, str> {
    if !xhtml.contains("/>") {
        return xhtml.into();
    }
    let bytes = xhtml.as_bytes();
    let (mut out, mut done, mut i) = (String::with_capacity(xhtml.len()), 0, 0);
    while let Some(lt) = xhtml[i..].find('<') {
        i += lt + 1;
        // Comments and character data hold no tags.
        let verbatim = [("!--", "-->"), ("![CDATA[", "]]>")]
            .into_iter()
            .find(|(open, _)| xhtml[i..].starts_with(open));
        if let Some((open, close)) = verbatim {
            let Some(end) = xhtml[i + open.len()..].find(close) else {
                break;
            };
            i += open.len() + end + close.len();
            continue;
        }
        if !bytes.get(i).is_some_and(u8::is_ascii_alphabetic) {
            continue;
        }
        let len = bytes[i..]
            .iter()
            .take_while(|b| !b.is_ascii_whitespace() && !matches!(b, b'/' | b'>'))
            .count();
        let name = &xhtml[i..i + len];
        let Some(end) = tag_end(bytes, i + len) else {
            break;
        };
        i = end + 1;
        if bytes[end - 1] == b'/' {
            if !VOID.iter().any(|void| void.eq_ignore_ascii_case(name)) {
                out.extend([&xhtml[done..end - 1], "></", name, ">"]);
                done = i;
            }
        } else if RAW.iter().any(|raw| raw.eq_ignore_ascii_case(name)) {
            let Some(close) = find_ignoring_case(bytes, i, &format!("</{name}")) else {
                break;
            };
            i = close;
        }
    }
    out.push_str(&xhtml[done..]);
    out.into()
}

/// The page title (`og:title`, else `<title>`) and the readable text as Markdown.
pub(super) fn to_markdown(html: &str) -> Result<(Option<String>, String)> {
    to_markdown_within(html, super::notes::MAX_BYTES)
}

fn to_markdown_within(html: &str, cap: u64) -> Result<(Option<String>, String)> {
    let paged = convert(html, cap, None)?;
    Ok((paged.title, paged.text))
}

/// Like `to_markdown` for a chapter of a book, noting where pages start: at the elements whose
/// ids are in `targets` (the page list; an empty id is the chapter itself) and at page breaks.
pub(super) fn to_paged_markdown(xhtml: &str, targets: &HashMap<String, u32>) -> Result<Paged> {
    let xhtml = close_empty(xhtml);
    convert(&xhtml, super::notes::MAX_BYTES, Some(targets))
}

fn convert(html: &str, cap: u64, targets: Option<&HashMap<String, u32>>) -> Result<Paged> {
    let doc = Document::from(shallow(html));
    let og = doc
        .select(r#"meta[property="og:title"]"#)
        .attr("content")
        .map(|t| t.to_string());
    let title = [og, Some(doc.select("title").text().to_string())]
        .into_iter()
        .flatten()
        .map(|t| {
            t.split_whitespace()
                .flat_map(|word| std::iter::once(' ').chain(word.chars()))
                .skip(1)
                .take(super::notes::MAX_TITLE_CHARS)
                .collect::<String>()
                .trim_end()
                .to_owned()
        })
        .find(|t| !t.is_empty());
    let mut out = Out::new(cap, targets);
    if let Some(&page) = targets.and_then(|targets| targets.get("")) {
        out.mark(page, Some(""));
    }
    let scope = ["article", "main", "body"]
        .into_iter()
        .find_map(|tag| doc.select(tag).nodes().first().cloned());
    if let Some(root) = scope {
        // A page header holds site chrome; inside an article or main it holds the title.
        let site = root.has_name("body");
        if site {
            for header in doc.select("header").nodes() {
                header.remove_from_parent();
            }
        }
        out.render(&root, 0);
    }
    out.flush("", "\n\n");
    if out.over {
        return Err(Error::TooLarge);
    }
    Ok(Paged {
        title,
        text: out.text.trim().to_owned(),
        breaks: out.breaks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn to_markdown(html: &str) -> (Option<String>, String) {
        super::to_markdown(html).unwrap()
    }

    #[test]
    fn deeply_nested_lists_do_not_multiply_the_output() {
        let html = format!("{}{}", "<ul><li>".repeat(150), "<li>x</li>".repeat(20_000));
        let (_, md) = to_markdown(&html);
        assert!(md.len() < html.len() * 3, "{} vs {}", md.len(), html.len());
    }

    #[test]
    fn a_page_over_the_budget_fails_instead_of_being_cut() {
        let pre = format!("<pre>{}</pre>", "x".repeat(100));
        let paragraphs = "<p>some words in a paragraph</p>".repeat(20);
        let fits = to_markdown_within(&paragraphs, 10_000).unwrap().1.len() as u64;
        assert_eq!(
            to_markdown_within(&paragraphs, fits + 8).unwrap().1.len() as u64,
            fits
        );
        assert_eq!(
            to_markdown_within(&paragraphs, fits / 2),
            Err(Error::TooLarge)
        );
        assert_eq!(to_markdown_within(&pre, 50), Err(Error::TooLarge));
        assert!(to_markdown_within(&pre, 500).is_ok());
    }

    #[test]
    fn titles_end_without_trailing_space() {
        let title = format!("{} z", "a".repeat(super::super::notes::MAX_TITLE_CHARS - 1));
        let (title, _) = to_markdown(&format!("<title>{title}</title>"));
        assert_eq!(
            title.unwrap(),
            "a".repeat(super::super::notes::MAX_TITLE_CHARS - 1)
        );
    }

    #[test]
    fn bounds_both_html_title_sources_in_unicode_characters() {
        let title = "🍎".repeat(super::super::notes::MAX_TITLE_CHARS + 1);
        for head in [
            format!("<title>{title}</title>"),
            format!(r#"<meta property="og:title" content="{title}">"#),
        ] {
            let (title, _) = to_markdown(&head);
            assert_eq!(
                title.unwrap(),
                "🍎".repeat(super::super::notes::MAX_TITLE_CHARS)
            );
        }
    }

    #[test]
    fn keeps_structure_and_drops_page_chrome() {
        let (title, md) = to_markdown(
            r#"<html><head><title> Fallback  </title><meta property="og:title" content="Клетка">
            <style>p{}</style></head><body>
            <header><a href="/">Site</a></header><nav><ul><li>Menu</li></ul></nav>
            <h1>Cell <em>biology</em></h1>
            <p>The <a href="https://x.test">nucleus</a> stores <code>DNA</code>
               and more.<script>alert(1)</script></p>
            <ul><li>one</li><li>two <b>bold</b><ul><li>nested</li></ul></li></ul>
            <ol><li>first</li><li>second</li></ol>
            <pre>line 1
  line 2</pre>
            <form><input name="q"><p>search form</p></form>
            <aside>ads</aside><footer>(c) site</footer></body></html>"#,
        );
        assert_eq!(title.as_deref(), Some("Клетка"));
        assert_eq!(
            md,
            "# Cell biology\n\nThe nucleus stores `DNA` and more.\n\n- one\n- two bold\n  - nested\n\n1. first\n2. second\n\n```\nline 1\n  line 2\n```"
        );
    }

    #[test]
    fn prefers_article_then_main_and_keeps_its_header() {
        let page = |inner: &str| format!("<body><p>outside</p>{inner}<p>after</p></body>");
        let (_, md) = to_markdown(&page(
            "<main><p>main text</p><article><header><h1>Title</h1></header><p>body</p><footer>x</footer></article></main>",
        ));
        assert_eq!(md, "Title\n\nbody".replace("Title", "# Title"));
        let (title, md) = to_markdown(&page("<main><p>main text</p></main>"));
        assert_eq!((title, md.as_str()), (None, "main text"));
        let (_, md) = to_markdown("<p>bare fragment");
        assert_eq!(md, "bare fragment");
    }

    #[test]
    fn tables_quotes_breaks_and_entities() {
        let (_, md) = to_markdown(
            "<body><table><tr><th>A</th><td>B &amp; C</td></tr><tr><td>1</td><td>2</td></tr></table>\
             <blockquote>quoted <br>line</blockquote><p hidden>secret</p><div>x<div>y</div></div></body>",
        );
        assert_eq!(md, "A | B & C\n\n1 | 2\n\n> quoted\nline\n\nx\n\ny");
    }

    /// Runs on a stack a quarter of a blocking thread's 2 MB, where recursion would abort.
    fn on_small_stack<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> T {
        std::thread::Builder::new()
            .stack_size(512 * 1024)
            .spawn(f)
            .unwrap()
            .join()
            .expect("no stack overflow or panic")
    }

    #[test]
    fn extreme_nesting_is_cut_off_quickly_without_overflowing_the_stack() {
        let start = std::time::Instant::now();
        let results = on_small_stack(|| {
            let n = 50_000;
            let nested = |open: &str, close: &str| {
                format!("<body><p>top</p>{}deep{}", open.repeat(n), close.repeat(n))
            };
            [
                nested("<div>", "</div>"),
                nested("<div/>", ""),
                nested("<span><b>", ""),
                nested("<ul><li>", ""),
                // Stray end tags must not make room for more depth.
                format!("<p>top</p>{}", "<div></b>".repeat(n)),
                format!("<p>top</p><svg>{}", "<div>".repeat(n)),
                format!("<p>top</p>{}", "<svg><math>".repeat(n)),
                format!("<p>top</p>{}", "<title>".repeat(n)),
            ]
            .map(|html| to_markdown(&html).1)
        });
        for md in results {
            assert!(md.starts_with("top"), "{md}");
            assert!(!md.contains("deep"));
        }
        assert!(start.elapsed().as_secs() < 5, "{:?}", start.elapsed());
    }

    #[test]
    fn shallow_counts_real_nesting_only() {
        let deep = |n: usize| format!("{}x{}", "<div>".repeat(n), "</div>".repeat(n));
        assert_eq!(shallow(&deep(MAX_DEPTH)), deep(MAX_DEPTH));
        assert!(shallow(&deep(MAX_DEPTH + 1)).len() < deep(MAX_DEPTH + 1).len());
        // Things that are not open elements: void and self-closing tags, siblings, comments,
        // script text, attribute values, drawings and implied closes.
        let flat = [
            "<br>".repeat(1000),
            "<p>a".repeat(1000),
            "<li>a".repeat(1000),
            "<div>a</div>".repeat(1000),
            format!("<!-- {} -->", "<div>".repeat(1000)),
            format!("<script>{}</script>", "i<n;<b ".repeat(1000)),
            format!("<a title=\"{}\">x</a>", "<div>".repeat(1000)),
            format!("<svg>{}</svg>", "<path/>".repeat(1000)),
        ];
        for html in flat {
            assert_eq!(shallow(&html), html);
        }
        // Unterminated tails and multi-byte text never panic.
        for html in [
            "<",
            "<di",
            "<div class=\"x",
            "<!-- x",
            "<script>é",
            "<é<div>é</div",
        ] {
            assert_eq!(shallow(html), html);
        }
    }

    #[test]
    fn code_and_pre_drop_scripts_and_hidden_parts() {
        let (_, md) = to_markdown(
            "<body><pre>a<script>alert(1)</script><span hidden>secret</span>b<br>c<style>p{}</style></pre>\
             <p>x <code>k<script>evil()</script>v<template>t</template></code> y</p></body>",
        );
        assert_eq!(md, "```\nab\nc\n```\n\nx `kv` y");
    }

    #[test]
    fn empty_pages_give_no_text() {
        assert_eq!(
            to_markdown("<body><nav>menu</nav><script>1</script></body>").1,
            ""
        );
        assert_eq!(to_markdown("").1, "");
    }

    fn paged(body: &str, targets: &[(&str, u32)]) -> (String, Vec<u32>) {
        let targets = targets
            .iter()
            .map(|&(id, page)| (id.to_owned(), page))
            .collect();
        let chapter = to_paged_markdown(&format!("<html><body>{body}</body></html>"), &targets);
        let chapter = chapter.unwrap();
        let pages = chapter.breaks.iter().map(|b| b.page).collect();
        (chapter.text.replace(MARK, "|"), pages)
    }

    #[test]
    fn a_page_break_loses_only_the_label_of_its_page() {
        let (text, pages) = paged(
            r#"<h2 epub:type="pagebreak" title="12">Глава 1</h2><p>Текст.</p>"#,
            &[],
        );
        assert_eq!(
            (text.as_str(), pages),
            (
                "|

## Глава 1\n\nТекст.",
                vec![12]
            )
        );
        // Prose stays however short it is; a label goes.
        for (inner, name) in [
            ("Да", "3"),
            ("mild", "3"),
            ("Iv", "3"),
            ("A-12", "A-13"),
            ("A very long line of the book", "3"),
        ] {
            let body = format!(r#"<div role="doc-pagebreak" aria-label="{name}">{inner}</div>"#);
            assert!(paged(&body, &[]).0.contains(inner), "{inner}");
        }
        for (inner, name) in [
            ("", "3"),
            (" 12 ", "x"),
            ("- 12 -", "x"),
            ("xiv", "x"),
            ("MCMXC", "x"),
            ("<b>A-12</b>", "page A-12"),
        ] {
            let body =
                format!(r#"<p>a <span epub:type="pagebreak" title="{name}">{inner}</span> b</p>"#);
            assert_eq!(paged(&body, &[]).0.replace('|', ""), "a b", "{inner}");
        }
        assert_eq!(
            paged(r#"<span epub:type="pagebreak">[7]</span>"#, &[]).1,
            [7]
        );
    }

    #[test]
    fn ids_inside_a_page_break_are_found() {
        let (text, pages) = paged(
            r#"<div epub:type="pagebreak"><span id="p5">5</span></div><p>Text.</p>"#,
            &[("p5", 5)],
        );
        assert_eq!(pages, [5, 5]); // the break by its text, and the id the list points at
        assert_eq!(text.replace('|', "").trim(), "Text.");
        // Marks alone make no heading and no quote.
        let (text, _) = paged(
            r#"<h1><a id="p1"/></h1><blockquote><a id="p2"/></blockquote><p>x</p>"#,
            &[("p1", 1), ("p2", 2)],
        );
        assert_eq!(text, "|\n\n|\n\nx");
    }

    #[test]
    fn self_closed_elements_hold_nothing() {
        let anchors: String = (1..=300)
            .map(|n| format!(r#"<a id="p{n}"/><p>{n}</p>"#))
            .collect();
        let (text, pages) = paged(&format!("{anchors}<p>The last one.</p>"), &[("p300", 300)]);
        assert!(text.ends_with("The last one."), "{text}");
        assert_eq!(pages, [300]);
        for (xhtml, html) in [
            (r#"<a title="a > b"/>x"#, r#"<a title="a > b"></a>x"#),
            ("<br/><img src='/'/>", "<br/><img src='/'/>"),
            (
                "<script src=\"x\"/><p>y</p>",
                "<script src=\"x\"></script><p>y</p>",
            ),
            (
                "<!-- <a/> --><![CDATA[<a/>]]><i/>",
                "<!-- <a/> --><![CDATA[<a/>]]><i></i>",
            ),
            (
                "<script>'<!--'</script><i/>",
                "<script>'<!--'</script><i></i>",
            ),
            (
                "<SCRIPT>'<!--'</SCRIPT><BR/><I/>",
                "<SCRIPT>'<!--'</SCRIPT><BR/><I></I>",
            ),
        ] {
            assert_eq!(close_empty(xhtml), html);
        }
        // Unterminated tails and text in any script never panic.
        for xhtml in ["</>", "<é/>", "<a/><b x=\"/>", "<a/><!-- />", "/><", "<a /"] {
            close_empty(xhtml);
        }
        // Web pages are read as HTML.
        assert_eq!(to_markdown("<div hidden/>gone").1, "");
    }

    #[test]
    fn hostile_page_breaks_are_read_at_once() {
        let start = std::time::Instant::now();
        let long = "x".repeat(1 << 20);
        for body in [
            "pagebreak ".repeat(100_000),
            "pagebreak/>".repeat(100_000),
            "<a pagebreak".repeat(100_000),
            r#"<span epub:type="pagebreak" title="5"/> "#.repeat(25_000),
            format!("{}{long}", r#"<div epub:type="pagebreak">"#.repeat(190)),
        ] {
            paged(&body, &[]);
        }
        assert!(start.elapsed().as_secs() < 20, "{:?}", start.elapsed());
    }
}
