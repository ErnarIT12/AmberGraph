//! Finds a quote the model returned in the source text, tolerating the usual differences
//! between what a model writes and what a PDF or note contains.

use std::ops::Range;

/// One normalised character and the bytes of the original text it stands for.
struct Folded {
    text: String,
    /// Original byte range of each character of `text`.
    spans: Vec<Range<usize>>,
}

fn fold_char(c: char) -> Option<char> {
    Some(match c {
        '\u{00AD}' => return None,
        '«' | '»' | '„' | '“' | '”' | '‟' | '"' => '"',
        '‘' | '’' | '‚' | '‛' | 'ʼ' | '\'' => '\'',
        '‐' | '‑' | '‒' | '–' | '—' | '―' | '−' | '-' => '-',
        'ё' | 'Ё' => 'е',
        c => c,
    })
}

/// Normalised form of `text`: see `find`. Keeps the original byte range of every character.
fn fold(text: &str) -> Folded {
    let mut out = Folded {
        text: String::with_capacity(text.len()),
        spans: Vec::with_capacity(text.len()),
    };
    let mut chars = text.char_indices().peekable();
    while let Some((at, c)) = chars.next() {
        let end = at + c.len_utf8();
        if matches!(c, '-' | '‐') {
            // A word broken across lines: "рас-\nтение" reads as "растение".
            let rest = &text[end..];
            let newline = if rest.starts_with("\r\n") {
                2
            } else {
                usize::from(rest.starts_with('\n'))
            };
            if newline > 0 {
                while chars.peek().is_some_and(|(i, _)| *i < end + newline) {
                    chars.next();
                }
                continue;
            }
        }
        if c.is_whitespace() {
            if out.text.ends_with(' ') {
                if let Some(last) = out.spans.last_mut() {
                    last.end = end;
                }
            } else {
                out.text.push(' ');
                out.spans.push(at..end);
            }
            continue;
        }
        let Some(c) = fold_char(c) else { continue };
        for c in c.to_lowercase() {
            out.text.push(c);
            out.spans.push(at..end);
        }
    }
    out
}

/// Byte range of `needle` in `haystack`. An exact match wins. Otherwise both sides are
/// normalised (quote and dash variants folded, `ё` as `е`, soft hyphens and line-break
/// hyphenation removed, whitespace runs collapsed, case ignored) and the match is mapped
/// back to the original bytes.
pub fn find(haystack: &str, needle: &str) -> Option<Range<usize>> {
    if needle.is_empty() {
        return None;
    }
    if let Some(at) = haystack.find(needle) {
        return Some(at..at + needle.len());
    }
    let needle = fold(needle.trim()).text;
    let needle = needle.trim();
    if needle.is_empty() {
        return None;
    }
    let hay = fold(haystack);
    let at = hay.text.find(needle)?;
    let first = hay.text[..at].chars().count();
    let last = first + needle.chars().count() - 1;
    Some(hay.spans[first].start..hay.spans[last].end)
}

/// UTF-16 code units in `text[..byte]`, the offset unit shared with the reader.
pub fn utf16_offset(text: &str, byte: usize) -> u32 {
    u32::try_from(text[..byte].encode_utf16().count()).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found<'a>(haystack: &'a str, needle: &str) -> Option<&'a str> {
        find(haystack, needle).map(|r| &haystack[r])
    }

    #[test]
    fn exact_match_returns_its_bytes() {
        let text = "Intro. Фотосинтез — это процесс. Конец.";
        let range = find(text, "Фотосинтез — это процесс.").unwrap();
        assert_eq!(&text[range.clone()], "Фотосинтез — это процесс.");
        assert_eq!(range.start, "Intro. ".len());
        assert_eq!(find(text, ""), None);
    }

    #[test]
    fn typographic_quotes_match_plain_ones_both_ways() {
        let text = "Он сказал: «Мир един» и ушёл.";
        assert_eq!(
            found(text, "сказал: \"Мир един\""),
            Some("сказал: «Мир един»")
        );
        let plain = "He said \"it's fine\" twice.";
        assert_eq!(found(plain, "said “it’s fine”"), Some("said \"it's fine\""));
    }

    #[test]
    fn dashes_fold_to_one() {
        let text = "Закон — это правило; длина 3–5 м.";
        assert_eq!(
            found(text, "Закон - это правило"),
            Some("Закон — это правило")
        );
        assert_eq!(found(text, "длина 3—5 м"), Some("длина 3–5 м"));
        assert_eq!(found("a−b", "a-b"), Some("a−b"));
    }

    #[test]
    fn yo_matches_ye_in_either_direction() {
        let text = "Зелёный лист поглощает свет.";
        assert_eq!(found(text, "зеленый лист"), Some("Зелёный лист"));
        assert_eq!(found("Зеленый лист", "Зелёный лист"), Some("Зеленый лист"));
    }

    #[test]
    fn pdf_hyphenation_and_soft_hyphens_are_removed() {
        let text = "Хлоро-\nфилл поглощает\nсвет, рас-\r\nтение растёт, ком\u{00AD}пакт.";
        assert_eq!(
            found(text, "Хлорофилл поглощает свет"),
            Some("Хлоро-\nфилл поглощает\nсвет")
        );
        assert_eq!(found(text, "растение растёт"), Some("рас-\r\nтение растёт"));
        assert_eq!(found(text, "компакт"), Some("ком\u{00AD}пакт"));
    }

    #[test]
    fn whitespace_runs_and_nbsp_collapse() {
        let text = "Масса\u{00A0}тела  и\n\n  сила   равны.";
        assert_eq!(found(text, "Масса тела и сила равны."), Some(text));
        assert_eq!(found(text, "  масса тела "), Some("Масса\u{00A0}тела"));
    }

    #[test]
    fn case_is_ignored_only_as_a_fallback() {
        let text = "Энергия сохраняется. энергия сохраняется.";
        assert_eq!(
            find(text, "энергия сохраняется").unwrap().start,
            text.rfind("энергия").unwrap()
        );
        assert_eq!(find(text, "ЭНЕРГИЯ СОХРАНЯЕТСЯ").unwrap().start, 0);
    }

    #[test]
    fn missing_quotes_are_not_found() {
        assert_eq!(find("Свет есть волна.", "Свет есть частица."), None);
        assert_eq!(find("abc", "   "), None);
        assert_eq!(find("", "x"), None);
    }

    #[test]
    fn match_ends_never_split_a_character() {
        let text = "😀 Ёлка — «зелёная».";
        let range = find(text, "елка - \"зеленая\"").unwrap();
        assert_eq!(&text[range], "Ёлка — «зелёная»");
    }

    #[test]
    fn utf16_offsets_count_surrogate_pairs() {
        let text = "😀 Привет";
        let at = text.find("Привет").unwrap();
        assert_eq!(utf16_offset(text, 0), 0);
        assert_eq!(utf16_offset(text, at), 3);
        assert_eq!(utf16_offset(text, text.len()), 9);
    }
}
