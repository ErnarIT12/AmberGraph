//! Readable Markdown from a web page: the article or main part, without page chrome. For a
//! chapter of a book it also notes where printed pages start.
use super::cleanup::{self, MARK};
use super::{Error, Result};
use dom_query::{Document, NodeRef};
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
/// Their content is text, never elements.
const RAW: [&str; 7] = [
    "script", "style", "textarea", "title", "xmp", "iframe", "noembed",
];

/// The longest prefix of `html` whose elements nest at most `MAX_DEPTH` deep, found by scanning
/// the tags the way the parser would open and close them. Stray end tags close nothing.
fn shallow(html: &str) -> &str {
    let (bytes, mut i) = (html.as_bytes(), 0);
    let mut open: Vec<String> = Vec::new();
    let mut unclosed: Vec<String> = Vec::new();
    let after = |from: usize, needle: &str| {
        let hay = &bytes[from..];
        hay.windows(needle.len())
            .position(|w| w.eq_ignore_ascii_case(needle.as_bytes()))
            .map(|p| from + p)
    };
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
        // Skip the attributes; a `>` inside quotes does not end the tag.
        let mut quote = None;
        i = start + len;
        while i < bytes.len() {
            match (quote, bytes[i]) {
                (None, b'>') => break,
                (None, q @ (b'"' | b'\'')) => quote = Some(q),
                (Some(q), c) if c == q => quote = None,
                _ => (),
            }
            i += 1;
        }
        i = (i + 1).min(bytes.len());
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

/// Longest text of a page-break element taken for its number rather than for prose.
const MAX_LABEL_CHARS: usize = 12;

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
            item: String::new(),
            targets,
            breaks: Vec::new(),
        }
    }

    fn mark(&mut self, page: u32, target: Option<&str>) {
        self.line.push(MARK);
        self.breaks.push(Break {
            page,
            target: target.map(str::to_owned),
        });
    }

    /// Notes the page that starts at an element of a book. True when the element is a page
    /// break that holds only its own number, which is not prose.
    fn page_start(&mut self, node: &NodeRef) -> bool {
        let Some(targets) = self.targets else {
            return false;
        };
        if let Some(id) = node.attr("id") {
            if let Some(&page) = targets.get(&*id) {
                self.mark(page, Some(&id));
            }
        }
        if !has_token(node, "epub:type", "pagebreak") && !has_token(node, "role", "doc-pagebreak") {
            return false;
        }
        let text = node.text();
        let short = text.trim().chars().count() <= MAX_LABEL_CHARS;
        let labels = [node.attr("title"), node.attr("aria-label")]
            .into_iter()
            .flatten();
        let page = labels
            .map(|label| cleanup::page_number(&label))
            .chain([short.then(|| cleanup::page_number(&text)).flatten()])
            .flatten()
            .next();
        if let Some(page) = page {
            self.mark(page, None);
        }
        short
    }

    /// Appends one block unless the budget is spent.
    fn append(&mut self, parts: &[&str]) {
        if !self.over {
            self.over = super::notes::append_markdown(&mut self.text, parts, self.cap).is_err();
        }
    }

    /// The last character of the line, page marks aside.
    fn last(&self) -> Option<char> {
        self.line.trim_end_matches(MARK).chars().next_back()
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
        if !line.is_empty() {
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

/// XHTML closes an empty element within its tag; the HTML parser would put all that follows
/// inside it. Page-break elements are closed properly, so that what they hold is their own.
fn close_empty_breaks(xhtml: &str) -> Cow<'_, str> {
    if !xhtml.contains("pagebreak") {
        return xhtml.into();
    }
    let (mut out, mut done) = (String::with_capacity(xhtml.len()), 0);
    for (at, _) in xhtml.match_indices("pagebreak") {
        if at < done {
            continue;
        }
        let Some(open) = xhtml[done..at].rfind('<').map(|i| done + i) else {
            continue;
        };
        let Some(close) = xhtml[at..].find('>').map(|i| at + i) else {
            break;
        };
        let Some(tag) = xhtml[open..close].strip_suffix('/') else {
            continue;
        };
        let name = tag[1..]
            .split(|c: char| c.is_whitespace())
            .next()
            .unwrap_or("");
        if tag[..at - open].contains('>') || FLAT.contains(&name) {
            continue;
        }
        out.extend([&xhtml[done..open], tag, "></", name, ">"]);
        done = close + 1;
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
    let xhtml = close_empty_breaks(xhtml);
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
}
