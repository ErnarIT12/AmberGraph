//! Rich Text Format to plain paragraphs: a small hand-rolled reader, no external parser.
use super::{Error, Result};
use encoding_rs::{Encoding, WINDOWS_1252};

const MAX_DEPTH: usize = 256;
/// Destinations whose content is not document text.
const SKIPPED: [&str; 12] = [
    "fonttbl",
    "colortbl",
    "stylesheet",
    "info",
    "pict",
    "listtable",
    "listoverridetable",
    "rsidtbl",
    "header",
    "footer",
    "object",
    "themedata",
];

#[derive(Clone, Copy)]
struct State {
    skip: bool,
    /// Characters to drop after a `\u` escape (the ANSI fallback).
    uc: usize,
    drop_next: usize,
}

struct Reader {
    out: String,
    /// Bytes of `\'hh` escapes and raw 8-bit text waiting for the code page.
    bytes: Vec<u8>,
    encoding: &'static Encoding,
    high_surrogate: Option<u16>,
}

impl Reader {
    fn flush(&mut self) {
        if !self.bytes.is_empty() {
            self.out
                .push_str(&self.encoding.decode_without_bom_handling(&self.bytes).0);
            self.bytes.clear();
        }
    }

    fn text(&mut self, s: &str) {
        self.flush();
        self.out.push_str(s);
    }

    fn unit(&mut self, unit: u16) {
        self.flush();
        match (self.high_surrogate.take(), unit) {
            (Some(high), 0xDC00..=0xDFFF) => {
                self.out
                    .extend(char::decode_utf16([high, unit]).map(|c| c.unwrap_or('\u{fffd}')));
            }
            (_, 0xD800..=0xDBFF) => self.high_surrogate = Some(unit),
            _ => self
                .out
                .push(char::from_u32(unit.into()).unwrap_or('\u{fffd}')),
        }
    }
}

fn code_page(n: i32) -> &'static Encoding {
    let label = match n {
        65001 => "utf-8".to_owned(),
        932 => "shift_jis".into(),
        936 => "gbk".into(),
        949 => "euc-kr".into(),
        950 => "big5".into(),
        10000 => "macintosh".into(),
        866 => "ibm866".into(),
        n => format!("windows-{n}"),
    };
    Encoding::for_label(label.as_bytes()).unwrap_or(WINDOWS_1252)
}

pub(super) fn extract(bytes: &[u8]) -> Result<(Option<String>, String)> {
    if !bytes.starts_with(b"{\\rtf") {
        return Err(Error::InvalidDocument);
    }
    let mut r = Reader {
        out: String::new(),
        bytes: Vec::new(),
        encoding: WINDOWS_1252,
        high_surrogate: None,
    };
    let root = State {
        skip: false,
        uc: 1,
        drop_next: 0,
    };
    let (mut state, mut stack) = (root, Vec::<State>::new());
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        i += 1;
        match b {
            b'{' => {
                if stack.len() >= MAX_DEPTH {
                    return Err(Error::InvalidDocument);
                }
                stack.push(state);
                state.drop_next = 0;
            }
            b'}' => state = stack.pop().ok_or(Error::InvalidDocument)?,
            b'\r' | b'\n' => (),
            b'\\' => {
                let Some(&next) = bytes.get(i) else { break };
                i += 1;
                match next {
                    b'\\' | b'{' | b'}' => literal(&mut r, &mut state, next),
                    b'\'' => {
                        let hex = bytes
                            .get(i..i + 2)
                            .filter(|h| h.iter().all(u8::is_ascii_hexdigit))
                            .and_then(|h| std::str::from_utf8(h).ok());
                        let value = hex.and_then(|h| u8::from_str_radix(h, 16).ok());
                        if value.is_some() {
                            i += 2;
                        }
                        if let Some(value) = value {
                            if state.drop_next > 0 {
                                state.drop_next -= 1;
                            } else if !state.skip {
                                r.bytes.push(value);
                            }
                        }
                    }
                    b'*' => state.skip = true,
                    b'~' if !state.skip => r.text("\u{a0}"),
                    b'_' if !state.skip => r.text("-"),
                    b'\r' | b'\n' if !state.skip => r.text("\n\n"),
                    b'a'..=b'z' | b'A'..=b'Z' => {
                        let start = i - 1;
                        while bytes.get(i).is_some_and(u8::is_ascii_alphabetic) {
                            i += 1;
                        }
                        let word = String::from_utf8_lossy(&bytes[start..i]).into_owned();
                        let sign = if bytes.get(i) == Some(&b'-') {
                            i += 1;
                            -1
                        } else {
                            1
                        };
                        let digits = i;
                        while bytes.get(i).is_some_and(u8::is_ascii_digit) {
                            i += 1;
                        }
                        let number = std::str::from_utf8(&bytes[digits..i])
                            .ok()
                            .and_then(|d| d.parse::<i32>().ok())
                            .map(|n| n * sign);
                        if i == digits && sign == -1 {
                            i -= 1; // the '-' was text, not a sign
                        }
                        if bytes.get(i) == Some(&b' ') {
                            i += 1;
                        }
                        control(&mut r, &mut state, &word, number);
                        if word == "bin" {
                            // Binary payload: not RTF syntax, whatever bytes it holds.
                            i = (i + number.unwrap_or(0).max(0) as usize).min(bytes.len());
                        }
                    }
                    _ => (),
                }
            }
            b => {
                if state.skip {
                    continue;
                }
                if state.drop_next > 0 {
                    state.drop_next -= 1;
                } else if b >= 0x80 {
                    r.bytes.push(b);
                } else {
                    literal(&mut r, &mut state, b);
                }
            }
        }
    }
    if !stack.is_empty() {
        return Err(Error::InvalidDocument);
    }
    r.flush();
    Ok((None, tidy(&r.out)))
}

fn literal(r: &mut Reader, state: &mut State, ch: u8) {
    if state.skip {
        return;
    }
    if state.drop_next > 0 {
        state.drop_next -= 1;
        return;
    }
    r.text(&(ch as char).to_string());
}

fn control(r: &mut Reader, state: &mut State, word: &str, number: Option<i32>) {
    if SKIPPED.contains(&word) {
        state.skip = true;
    }
    if state.skip {
        return;
    }
    match word {
        "par" | "sect" | "row" => r.text("\n\n"),
        "line" => r.text("\n"),
        "tab" | "cell" => r.text("\t"),
        "emdash" => r.text("—"),
        "endash" => r.text("–"),
        "bullet" => r.text("•"),
        "lquote" => r.text("‘"),
        "rquote" => r.text("’"),
        "ldblquote" => r.text("“"),
        "rdblquote" => r.text("”"),
        "ansicpg" => r.encoding = code_page(number.unwrap_or(1252)),
        "uc" => state.uc = number.unwrap_or(1).clamp(0, 8) as usize,
        "u" => {
            if let Some(n) = number {
                r.unit(n as u16);
                state.drop_next = state.uc;
            }
        }
        _ => (),
    }
}

/// Trims line ends and limits blank runs to one empty line.
fn tidy(text: &str) -> String {
    let mut out = String::new();
    let mut blanks = 0;
    for line in text.lines().map(str::trim_end) {
        blanks = if line.is_empty() { blanks + 1 } else { 0 };
        if blanks <= 1 {
            out.push_str(line);
            out.push('\n');
        }
    }
    out.trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::super::import_tests::{failure, import_file, note_of};
    use super::*;

    fn text(rtf: &str) -> String {
        extract(rtf.as_bytes()).unwrap().1
    }

    #[test]
    fn paragraphs_escapes_and_skipped_destinations() {
        let rtf = r"{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Times;}}{\colortbl;\red0;}{\*\generator Word;}{\info{\title Secret}}
\pard Hello\tab world\par Second {\b bold} \{braces\} \\ back\line next\par}";
        assert_eq!(
            text(rtf),
            "Hello\tworld\n\nSecond bold {braces} \\ back\nnext"
        );
    }

    #[test]
    fn code_pages_and_unicode_escapes() {
        assert_eq!(text(r"{\rtf1\ansicpg1252 caf\'e9 \'93q\'94}"), "café “q”");
        assert_eq!(
            text(r"{\rtf1\ansicpg1251 \'cf\'f0\'e8\'e2\'e5\'f2}"),
            "Привет"
        );
        // \uc1 skips the fallback character; negative numbers wrap; \uc0 skips none.
        assert_eq!(
            text(r"{\rtf1 \u1055?\u-3993?x {\uc0\u1088 y}}"),
            "П\u{f067}x рy"
        );
        // A surrogate pair is one character.
        assert_eq!(text(r"{\rtf1 \u-10179?\u-8704?ok}"), "😀ok");
    }

    #[test]
    fn bad_hex_escapes_and_binary_payloads() {
        assert_eq!(text(r"{\rtf1 a\'zzb\'+1c}"), "azzb+1c");
        assert_eq!(text(r"{\rtf1 a\bin4 }}{{b}"), "ab");
    }

    #[test]
    fn depth_and_header_are_checked() {
        let deep = format!("{{\\rtf1 {}x{}}}", "{".repeat(300), "}".repeat(300));
        assert_eq!(extract(deep.as_bytes()), Err(Error::InvalidDocument));
        assert_eq!(extract(b"plain text"), Err(Error::InvalidDocument));
        assert_eq!(extract(b"{\\rtf1 unclosed"), Err(Error::InvalidDocument));
        assert_eq!(failure("a.rtf", b"{\\rtf1{\\fonttbl x}}"), Error::NoText);
    }

    #[test]
    fn rtf_files_import_with_their_stem_as_title() {
        let (_temp, lib, outcome) = import_file("урок.rtf", br"{\rtf1\ansi Hello\par World}");
        let note = note_of(&lib, &outcome);
        assert!(note.contains("kind: rtf") && note.contains("title: урок"));
        assert!(note.ends_with("Hello\n\nWorld"));
    }
}
