//! Models put LaTeX in JSON strings and often forget to double its backslashes. `\frac` is then
//! an invalid escape, and `\theta` or `\times` are valid ones that silently turn into a tab or
//! newline. This repairs the text before it is parsed; correctly doubled input is unchanged.

/// LaTeX commands that start with `n`, `r` or `t`, which JSON would read as `\n`, `\r`, `\t`.
/// Matched whole, so prose like "\nThe" (a newline, then a word) stays a newline.
const COMMANDS: &[&str] = &[
    "nabla",
    "ne",
    "neq",
    "nu",
    "ni",
    "not",
    "notin",
    "nolimits",
    "newline",
    "nless",
    "nleq",
    "ngeq",
    "ngtr",
    "nmid",
    "nrightarrow",
    "nleftarrow",
    "nsubseteq",
    "nparallel",
    "ncong",
    "nexists",
    "right",
    "rho",
    "rangle",
    "rightarrow",
    "rfloor",
    "rceil",
    "rm",
    "rightleftharpoons",
    "theta",
    "times",
    "tau",
    "tan",
    "tanh",
    "text",
    "textbf",
    "textit",
    "textrm",
    "textsf",
    "texttt",
    "tilde",
    "to",
    "top",
    "triangle",
    "therefore",
    "tfrac",
    "tbinom",
    "tag",
    "tiny",
];

fn escape_is_valid(chars: &[char], at: usize) -> bool {
    match chars.get(at + 1) {
        Some('"' | '/') => true,
        Some('u') => {
            let hex = chars.get(at + 2..at + 6);
            hex.is_some_and(|h| h.iter().all(char::is_ascii_hexdigit))
        }
        Some('b' | 'f') => !chars.get(at + 2).is_some_and(char::is_ascii_alphabetic),
        Some('n' | 'r' | 't') => {
            let word: String = chars[at + 1..]
                .iter()
                .take_while(|c| c.is_ascii_alphabetic())
                .collect();
            !COMMANDS.contains(&word.as_str())
        }
        _ => false,
    }
}

/// `text` with every backslash that is not a real JSON escape doubled.
pub fn repair_backslashes(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len() + 8);
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c != '\\' {
            out.push(c);
        } else if chars.get(i + 1) == Some(&'\\') {
            out.push_str("\\\\");
            i += 1;
        } else if escape_is_valid(&chars, i) {
            out.push('\\');
        } else {
            out.push_str("\\\\");
        }
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn parsed(raw: &str) -> String {
        let value: Value = serde_json::from_str(&repair_backslashes(raw)).unwrap();
        value["t"].as_str().unwrap().to_owned()
    }

    #[test]
    fn undoubled_commands_survive() {
        for tex in [
            r"\frac{a}{b}",
            r"\theta",
            r"\times",
            r"\nabla f",
            r"a \neq b",
            r"\text{m}",
            r"\beta + \bar{x}",
            r"\alpha \to \infty",
            r"\left( x \right)",
            r"\rho",
            r"\sqrt{x}",
        ] {
            assert_eq!(parsed(&format!(r#"{{"t":"${tex}$"}}"#)), format!("${tex}$"));
        }
    }

    #[test]
    fn doubled_commands_are_unchanged() {
        assert_eq!(
            parsed(r#"{"t":"$\\frac{a}{b}$ \\theta"}"#),
            r"$\frac{a}{b}$ \theta"
        );
        assert_eq!(repair_backslashes(r#"{"t":"\\\\"}"#), r#"{"t":"\\\\"}"#);
    }

    #[test]
    fn real_escapes_are_kept() {
        assert_eq!(
            parsed(r#"{"t":"one\nThe two\tgo\r"}"#),
            "one\nThe two\tgo\r"
        );
        assert_eq!(
            parsed(r#"{"t":"say \"hi\" a\/b é é"}"#),
            "say \"hi\" a/b é é"
        );
        assert_eq!(parsed(r#"{"t":"x\n\ny"}"#), "x\n\ny");
    }

    #[test]
    fn a_short_unicode_escape_is_repaired() {
        assert_eq!(parsed(r#"{"t":"\u12"}"#), r"\u12");
    }
}
