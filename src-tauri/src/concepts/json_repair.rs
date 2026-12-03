//! Repair single LaTeX backslashes in model JSON before JSON decoding can turn them into
//! control characters. Correctly doubled backslashes and Unicode escapes pass through.

/// Common control words that JSON could decode as a newline, return or tab. Only whole
/// TeX names match: a newline followed by "The" in prose stays a newline.
const COMMANDS: &[&str] = &[
    "nabla",
    "ne",
    "neq",
    "neg",
    "nu",
    "ni",
    "not",
    "notin",
    "notni",
    "nolimits",
    "newline",
    "nless",
    "nleq",
    "ngeq",
    "ngtr",
    "nmid",
    "nrightarrow",
    "nleftarrow",
    "nleftrightarrow",
    "nsubset",
    "nsupset",
    "nsubseteq",
    "nsupseteq",
    "nparallel",
    "ncong",
    "nexists",
    "nsim",
    "nearrow",
    "nwarrow",
    "newton",
    "nano",
    "nanometer",
    "nanometre",
    "root",
    "radical",
    "right",
    "rho",
    "rangle",
    "rbrace",
    "rbrack",
    "rvert",
    "rVert",
    "rightarrow",
    "rfloor",
    "rceil",
    "rm",
    "rightleftharpoons",
    "rightleftarrows",
    "rightharpoonup",
    "rightharpoondown",
    "rule",
    "raisebox",
    "radian",
    "rad",
    "rgroup",
    "rhd",
    "theta",
    "times",
    "tau",
    "tan",
    "tg",
    "tanh",
    "text",
    "textbf",
    "textit",
    "textrm",
    "textsf",
    "texttt",
    "textnormal",
    "textstyle",
    "textcolor",
    "tilde",
    "to",
    "top",
    "triangle",
    "triangleq",
    "triangleleft",
    "triangleright",
    "therefore",
    "tfrac",
    "tbinom",
    "tag",
    "tiny",
    "thickspace",
    "thinspace",
    "textrightarrow",
    "tesla",
    "tonne",
    "tera",
];

fn json_escape(tail: &str, in_math: bool) -> bool {
    match tail.as_bytes().first() {
        Some(b'"' | b'/') => true,
        Some(b'u') => tail
            .as_bytes()
            .get(1..5)
            .is_some_and(|hex| hex.iter().all(u8::is_ascii_hexdigit)),
        // Backspace and form feed are uncommon in study text. Prefer a TeX word
        // (fraction, vector, unit, etc.) if more letters follow either escape.
        Some(b'b' | b'f') => !tail.as_bytes().get(1).is_some_and(u8::is_ascii_alphabetic),
        Some(b'n' | b'r' | b't') => {
            let end = tail.bytes().take_while(u8::is_ascii_alphabetic).count();
            let word = &tail[..end];
            // In prose, "\ne = mc^2" can mean a newline followed by "e = mc^2".
            // For two-letter commands prefer the JSON control in prose, LaTeX in math.
            // Longer textbook command names are distinctive enough to repair even bare.
            !COMMANDS.contains(&word) || (!in_math && word.len() == 2)
        }
        _ => false,
    }
}

/// Check for the other dollar in this JSON string. A lone price must not turn later
/// newline escapes into LaTeX. Both single and already-doubled escaped dollars are literal.
fn has_dollar_closer(after: &str) -> bool {
    let mut rest = after;
    while let Some(at) = rest.find(['\\', '$', '"']) {
        let tail = &rest[at..];
        match tail.as_bytes()[0] {
            b'"' => return false,
            b'$' => {
                let body = &after[..after.len() - tail.len()];
                return !body.is_empty()
                    && !body.ends_with(|c: char| c.is_whitespace() || c == '\\')
                    && !tail[1..].starts_with(|c: char| c.is_ascii_digit());
            }
            _ => {
                let doubled = tail.starts_with(r"\\");
                rest = &tail[if doubled { 2 } else { 1 }..];
                if rest.starts_with('$') || (!doubled && rest.starts_with('"')) {
                    rest = &rest[1..];
                }
            }
        }
    }
    false
}

pub fn repair_backslashes(text: &str) -> String {
    let mut rest = text;
    let mut out = String::with_capacity(text.len());
    let mut close = "";
    while let Some(at) = rest.find(['\\', '"', '$']) {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let mut take = 1;
        if rest.starts_with('"') {
            close = "";
        } else if let Some(after) = rest.strip_prefix('$') {
            let delim = if after.starts_with('$') { "$$" } else { "$" };
            if close == delim {
                close = "";
            } else if close.is_empty()
                && (delim == "$$"
                    || (!text[..text.len() - rest.len()].ends_with(|c: char| c.is_ascii_digit())
                        && !after.starts_with(char::is_whitespace)
                        && has_dollar_closer(after)))
            {
                close = delim;
            }
            take = delim.len();
        } else {
            let doubled = rest.starts_with(r"\\");
            let slash = if doubled { 2 } else { 1 };
            let tail = &rest[slash..];
            if !doubled && !json_escape(tail, !close.is_empty()) {
                out.push('\\');
            }
            take = slash;
            match tail.as_bytes().first() {
                Some(b'(') if close.is_empty() => close = ")",
                Some(b'[') if close.is_empty() => close = "]",
                Some(b')') if close == ")" => close = "",
                Some(b']') if close == "]" => close = "",
                // An escaped dollar is literal, and an escaped JSON quote stays in the string.
                Some(b'$') => take += 1,
                Some(b'"') if !doubled => take += 1,
                _ => {}
            }
        }
        out.push_str(&rest[..take]);
        rest = &rest[take..];
    }
    out.push_str(rest);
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
            r"\root 3 \of{x} = \tfrac{a}{b}",
            r"\tg\theta = \tan\theta",
            r"\unit{\tesla} \quad \bm{B}",
        ] {
            assert_eq!(parsed(&format!(r#"{{"t":"${tex}$"}}"#)), format!("${tex}$"));
        }
    }

    #[test]
    fn prose_controls_and_textbook_formulas_round_trip_in_ent_item_fields() {
        let raw = r#"{"stem":"Line\ne = mc^2\ni = 0\nu = 1\t$A \ne B \ni \nu$\n$\neg P$","options":["$\textstyle \frac{\beta}{\sqrt{x}}$","$\rbrace \notin \bigcup \underbrace{x}$","$\tan\theta \times \boldsymbol{v}$","$\ce{A \rightleftharpoons B}$\t$\unit{\newton}$"]}"#;
        let value: Value = serde_json::from_str(&repair_backslashes(raw)).unwrap();
        assert_eq!(
            value["stem"],
            "Line\ne = mc^2\ni = 0\nu = 1\t$A \\ne B \\ni \\nu$\n$\\neg P$"
        );
        assert_eq!(
            value["options"],
            serde_json::json!([
                r"$\textstyle \frac{\beta}{\sqrt{x}}$",
                r"$\rbrace \notin \bigcup \underbrace{x}$",
                r"$\tan\theta \times \boldsymbol{v}$",
                "$\\ce{A \\rightleftharpoons B}$\t$\\unit{\\newton}$"
            ])
        );
        assert_eq!(
            parsed(r#"{"t":"\ne\n$\ne$\n\(\ni\)\t\\[\nu\\]"}"#),
            "\ne\n$\\ne$\n\\(\\ni\\)\t\\[\\nu\\]"
        );
        assert_eq!(
            parsed(r#"{"t":"Cost $5.\ne = mc^2; then $x \ne y$."}"#),
            "Cost $5.\ne = mc^2; then $x \\ne y$."
        );
        assert_eq!(parsed(r#"{"t":"\u03b2"}"#), "β");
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
