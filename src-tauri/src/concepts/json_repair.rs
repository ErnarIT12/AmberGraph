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

/// A control escape at a possible formula boundary. A whole TeX command such as
/// \ne, \rho or \theta remains part of the formula being tested.
fn math_space(tail: &str) -> Option<u8> {
    let c = *tail.as_bytes().first()?;
    (matches!(c, b'n' | b'r' | b't') && json_escape(tail, true)).then_some(c)
}

/// Whether a run of backslashes applies to the next character, judged after JSON decoding.
/// A lone one is repaired into a pair, so one or two raw slashes both give one literal slash.
fn escapes_next(raw_slashes: usize) -> bool {
    !raw_slashes.div_ceil(2).is_multiple_of(2)
}

fn has_dollar_closer(mut rest: &str) -> bool {
    let mut after_space = true;
    while let Some(at) = rest.find(['\\', '$', '"', '\r', '\n']) {
        if at > 0 {
            after_space = rest[..at].ends_with(char::is_whitespace);
        }
        rest = &rest[at..];
        if let Some(after) = rest.strip_prefix('$') {
            return !after_space && !after.starts_with(|c: char| c.is_ascii_digit());
        }
        if !rest.starts_with('\\') {
            return false; // end of the string or line
        }

        let tail = rest.trim_start_matches('\\');
        let slashes = rest.len() - tail.len();
        rest = tail;
        after_space = false;
        if !slashes.is_multiple_of(2) {
            match math_space(tail) {
                Some(b'n' | b'r') => return false,
                Some(b't') => {
                    after_space = true;
                    rest = &tail[1..];
                    continue;
                }
                _ => {}
            }
            if let Some(after) = tail.strip_prefix('"') {
                rest = after;
            }
        }
        if escapes_next(slashes) {
            if let Some(after) = tail.strip_prefix('$') {
                rest = after;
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
            let delim = if close != "$" && after.starts_with('$') {
                "$$"
            } else {
                "$"
            };
            if close == delim {
                close = "";
            } else if close.is_empty()
                && (delim == "$$"
                    || (!text[..text.len() - rest.len()].ends_with(|c: char| c.is_ascii_digit())
                        && !after.starts_with(char::is_whitespace)
                        && after.strip_prefix('\\').and_then(math_space).is_none()
                        && has_dollar_closer(after)))
            {
                close = delim;
            }
            take = delim.len();
        } else {
            let tail = rest.trim_start_matches('\\');
            let slashes = rest.len() - tail.len();
            let single = !slashes.is_multiple_of(2);
            if single && !json_escape(tail, !close.is_empty()) {
                out.push('\\');
            }
            take = slashes;
            // An even decoded run is a LaTeX line break such as `\\[4pt]`, not a delimiter or an escape.
            let escapes = escapes_next(slashes);
            match tail.as_bytes().first() {
                Some(b'(' | b'[' | b')' | b']') if !escapes => {}
                Some(b'(') if close.is_empty() => close = ")",
                Some(b'[') if close.is_empty() => close = "]",
                Some(b')') if close == ")" => close = "",
                Some(b']') if close == "]" => close = "",
                Some(b'$') if escapes => take += 1,
                Some(b'"') if single => take += 1,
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
    fn prices_do_not_borrow_a_dollar_from_a_later_formula() {
        for (raw, expected) in [
            (
                r#"{"t":"Cost $5. Then $x \ne y$"}"#,
                r"Cost $5. Then $x \ne y$",
            ),
            (r#"{"t":"Cost $5.\n$x \ne y$"}"#, "Cost $5.\n$x \\ne y$"),
            (
                r#"{"t":"Цена $5. Затем $x \ne y$"}"#,
                r"Цена $5. Затем $x \ne y$",
            ),
            (r#"{"t":"Цена $5.\r\n$x \ne y$"}"#, "Цена $5.\r\n$x \\ne y$"),
            (
                r#"{"t":"Цена $5.\rсм. $x \ne y$"}"#,
                "Цена $5.\rсм. $x \\ne y$",
            ),
            (r#"{"t":"Cost $5.\t$x \ne y$"}"#, "Cost $5.\t$x \\ne y$"),
            (r#"{"t":"$x=5$$\ne=1"}"#, "$x=5$$\ne=1"),
            (r#"{"t":"$\tthen \ne$"}"#, "$\tthen \ne$"),
            (r#"{"t":"$\nthen \ne$"}"#, "$\nthen \ne$"),
            (r#"{"t":"$\rthen \ne$"}"#, "$\rthen \ne$"),
            (r#"{"t":"$x \ne y\t$"}"#, "$x \ne y\t$"),
            (r#"{"t":"$x \ne y\r$"}"#, "$x \ne y\r$"),
            (r#"{"t":"$\theta \ne \rho$"}"#, r"$\theta \ne \rho$"),
        ] {
            assert_eq!(parsed(raw), expected, "{raw}");
        }
    }

    #[test]
    fn dollars_follow_decoded_backslash_parity_at_either_end() {
        for (raw, expected) in [
            (r#"{"t":"C:\$x \ne y$"}"#, "C:\\$x \ne y$"),
            (r#"{"t":"C:\\$x \ne y$"}"#, "C:\\$x \ne y$"),
            (r#"{"t":"C:\\\$x \ne y$"}"#, r"C:\\$x \ne y$"),
            (r#"{"t":"C:\\\\$x \ne y$"}"#, r"C:\\$x \ne y$"),
            (r#"{"t":"$x \ne y\\$"}"#, "$x \ne y\\$"),
            (r#"{"t":"$x \ne y\\\\$"}"#, r"$x \ne y\\$"),
            (r#"{"t":"$x\\$ \ne y$"}"#, r"$x\$ \ne y$"),
        ] {
            assert_eq!(parsed(raw), expected, "{raw}");
        }
    }

    #[test]
    fn a_latex_line_break_neither_opens_nor_closes_a_formula() {
        for (raw, expected) in [
            (r#"{"t":"\\(a\\\\) \ne b\\)"}"#, r"\(a\\) \ne b\)"),
            (r#"{"t":"\\[a \\\\] \ne b\\]"}"#, r"\[a \\] \ne b\]"),
            (r#"{"t":"a \\\\[4pt] b\ne = 1"}"#, "a \\\\[4pt] b\ne = 1"),
            (r#"{"t":"a \\\\(b)\ne = 1"}"#, "a \\\\(b)\ne = 1"),
        ] {
            assert_eq!(parsed(raw), expected, "{raw}");
        }
    }

    #[test]
    fn an_unfinished_formula_cannot_change_the_next_json_string() {
        for opener in ["$", "$$"] {
            let raw = format!(r#"{{"formula":"{opener}x","t":"Line\ne = 1"}}"#);
            assert_eq!(parsed(&raw), "Line\ne = 1");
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
