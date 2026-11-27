//! The importable file formats: one list of extensions and the document kind of each.

/// Every extension `import_files` accepts (lowercase, no dot).
pub const EXTENSIONS: &[&str] = &[
    "md", "txt", "pdf", "docx", "pptx", "html", "htm", "epub", "odt", "odp", "rtf", "csv", "tsv",
    "xlsx", "tex", "json", "yaml", "yml", "xml", "py", "js", "ts", "tsx", "jsx", "rs", "c", "cpp",
    "h", "java", "go", "sql",
];

/// The `kind` stored in a note's frontmatter for files with this extension.
pub(super) fn kind(ext: &str) -> Option<&'static str> {
    if !EXTENSIONS.contains(&ext) {
        return None;
    }
    Some(match ext {
        "md" => "md",
        "txt" => "txt",
        "pdf" => "pdf",
        "docx" => "docx",
        "pptx" => "pptx",
        "html" | "htm" => "html",
        "epub" => "epub",
        "odt" => "odt",
        "odp" => "odp",
        "rtf" => "rtf",
        "csv" | "tsv" | "xlsx" => "table",
        _ => "code",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_extension_has_a_kind_and_is_unique() {
        for ext in EXTENSIONS {
            assert!(kind(ext).is_some(), "{ext}");
            assert_eq!(EXTENSIONS.iter().filter(|e| *e == ext).count(), 1);
            assert_eq!(*ext, ext.to_ascii_lowercase());
        }
        assert_eq!(kind("exe"), None);
        assert_eq!(kind("yml"), Some("code"));
    }
}
