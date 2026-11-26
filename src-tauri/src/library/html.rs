//! Readable Markdown from a web page: the article or main part, without page chrome.
use dom_query::{Document, NodeRef};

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

#[derive(Default)]
struct Out {
    text: String,
    line: String,
    /// One entry per open list: the next number for `ol`, `None` for `ul`.
    lists: Vec<Option<usize>>,
    /// Marker of the list item being written; it goes before the item's first line.
    item: String,
}

impl Out {
    fn inline(&mut self, s: &str) {
        for word in s.split_whitespace() {
            if !self.line.is_empty() && !self.line.ends_with([' ', '\n']) {
                self.line.push(' ');
            }
            self.line.push_str(word);
        }
        // Whitespace between two inline elements still separates words.
        if s.ends_with(char::is_whitespace) && !self.line.is_empty() && !self.line.ends_with(' ') {
            self.line.push(' ');
        }
    }

    /// Ends the current line as a block; `gap` is what follows it.
    fn flush(&mut self, prefix: &str, gap: &str) {
        let line = std::mem::take(&mut self.line);
        let line = line.trim();
        if !line.is_empty() {
            self.text.push_str(&std::mem::take(&mut self.item));
            self.text.push_str(prefix);
            self.text.push_str(line);
            self.text.push_str(gap);
        }
    }

    fn gap(&self) -> &'static str {
        if self.lists.is_empty() {
            "\n\n"
        } else {
            "\n"
        }
    }

    fn render(&mut self, node: &NodeRef) {
        if node.is_text() {
            self.inline(&node.text());
            return;
        }
        let Some(name) = node.node_name() else {
            return self.children(node); // the document itself
        };
        let name = &*name;
        if DROP.contains(&name) || node.has_attr("hidden") {
            return;
        }
        match name {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                self.flush("", "\n\n");
                self.children(node);
                let level = usize::from(name.as_bytes()[1] - b'0');
                self.flush(&format!("{} ", "#".repeat(level)), "\n\n");
            }
            "ul" | "ol" => {
                self.flush("", self.gap());
                self.lists.push((name == "ol").then_some(1));
                self.children(node);
                self.lists.pop();
                if self.lists.is_empty() {
                    self.text.push('\n');
                }
            }
            "li" => {
                self.flush("", self.gap());
                let indent = "  ".repeat(self.lists.len().saturating_sub(1));
                let marker = match self.lists.last_mut() {
                    Some(Some(n)) => {
                        *n += 1;
                        format!("{}. ", *n - 1)
                    }
                    _ => "- ".to_owned(),
                };
                self.item = format!("{indent}{marker}");
                self.children(node);
                self.flush("", "\n");
                self.item.clear();
            }
            "pre" => {
                self.flush("", "\n\n");
                let code = node.text();
                self.text
                    .push_str(&format!("```\n{}\n```\n\n", code.trim_matches('\n')));
            }
            "code" => self.inline(&format!("`{}`", node.text().trim())),
            "br" => {
                self.line.truncate(self.line.trim_end().len());
                self.line.push('\n');
            }
            "td" | "th" => {
                if !self.line.is_empty() {
                    self.line.push_str(" | ");
                }
                self.children(node);
            }
            "blockquote" => {
                self.flush("", "\n\n");
                self.children(node);
                self.flush("> ", "\n\n");
            }
            _ if BLOCKS.contains(&name) => {
                self.flush("", "\n\n");
                self.children(node);
                self.flush("", "\n\n");
            }
            _ => self.children(node),
        }
    }

    fn children(&mut self, node: &NodeRef) {
        for child in node.children_it(false) {
            self.render(&child);
        }
    }
}

/// The page title (`og:title`, else `<title>`) and the readable text as Markdown.
pub(super) fn to_markdown(html: &str) -> (Option<String>, String) {
    let doc = Document::from(html);
    let og = doc
        .select(r#"meta[property="og:title"]"#)
        .attr("content")
        .map(|t| t.to_string());
    let title = [og, Some(doc.select("title").text().to_string())]
        .into_iter()
        .flatten()
        .map(|t| t.split_whitespace().collect::<Vec<_>>().join(" "))
        .find(|t| !t.is_empty());
    let mut out = Out::default();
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
        out.render(&root);
    }
    out.flush("", "\n\n");
    (title, out.text.trim().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn empty_pages_give_no_text() {
        assert_eq!(
            to_markdown("<body><nav>menu</nav><script>1</script></body>").1,
            ""
        );
        assert_eq!(to_markdown("").1, "");
    }
}
