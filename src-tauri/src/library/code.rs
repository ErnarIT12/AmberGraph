//! Source and data files as fenced code blocks, split so each chunk stays inside one block.
use super::{Error, Result};

const SECTION_LINES: usize = 120;

fn language(ext: &str) -> &str {
    match ext {
        "tex" => "latex",
        "yml" => "yaml",
        "h" => "c",
        "py" => "python",
        "js" => "javascript",
        "ts" => "typescript",
        "rs" => "rust",
        other => other,
    }
}

/// A fence longer than any backtick run in `body`, so the content cannot close it.
fn fenced(lang: &str, body: &str) -> String {
    let longest = body.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat((longest + 1).max(3));
    format!("{fence}{lang}\n{body}\n{fence}")
}

pub(super) fn extract(bytes: &[u8], ext: &str) -> Result<(Option<String>, String)> {
    let text = std::str::from_utf8(bytes).map_err(|_| Error::InvalidText)?;
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Err(Error::NoText);
    }
    let lang = language(ext);
    let lines: Vec<&str> = text.lines().collect();
    if lines.len() <= SECTION_LINES {
        return Ok((None, fenced(lang, &lines.join("\n"))));
    }
    let sections = lines.chunks(SECTION_LINES).enumerate().map(|(i, chunk)| {
        let first = i * SECTION_LINES + 1;
        let last = first + chunk.len() - 1;
        format!(
            "## Lines {first}–{last}\n\n{}",
            fenced(lang, &chunk.join("\n"))
        )
    });
    Ok((None, sections.collect::<Vec<_>>().join("\n\n")))
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::*;

    fn md(text: &str, ext: &str) -> String {
        extract(text.as_bytes(), ext).unwrap().1
    }

    #[test]
    fn short_files_get_one_fence_with_a_language() {
        assert_eq!(md("fn main() {}\r\n", "rs"), "```rust\nfn main() {}\n```");
        assert_eq!(md("a: 1", "yml"), "```yaml\na: 1\n```");
        assert_eq!(md("\\section{A}", "tex"), "```latex\n\\section{A}\n```");
        assert_eq!(md("int x;", "h"), "```c\nint x;\n```");
    }

    #[test]
    fn the_fence_outgrows_backticks_in_the_content() {
        let out = md("let s = \"```\";\n`x`", "js");
        assert_eq!(out, "````javascript\nlet s = \"```\";\n`x`\n````");
    }

    #[test]
    fn long_files_split_into_line_sections() {
        let text = (1..=250)
            .map(|i| format!("l{i}"))
            .collect::<Vec<_>>()
            .join("\n");
        let out = md(&text, "py");
        let headings: Vec<_> = out.lines().filter(|l| l.starts_with("## ")).collect();
        assert_eq!(
            headings,
            ["## Lines 1–120", "## Lines 121–240", "## Lines 241–250"]
        );
        assert_eq!(out.matches("```python").count(), 3);
        assert!(out.contains("l121\n") && out.ends_with("l250\n```"));
    }

    #[test]
    fn code_files_import_with_kind_code() {
        let (_temp, lib, outcome) = import_file("main.go", b"package main\n");
        let note = note_of(&lib, &outcome);
        assert!(note.contains("kind: code") && note.ends_with("```go\npackage main\n```"));
        assert_eq!(failure("a.json", b"{\0}"), Error::InvalidText);
        assert_eq!(failure("a.json", &[0xff, 0xfe]), Error::InvalidText);
        assert_eq!(failure("a.sql", b" \n"), Error::NoText);
    }
}
