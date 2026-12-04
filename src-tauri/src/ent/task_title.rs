//! Plain, searchable graph labels for exam cards; the vault keeps the original task separately.
use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};

const MAX_TITLE: usize = 200;
/// Stand-ins for text the Markdown parser must not read start here (a private-use plane).
const HELD: u32 = 0xF0000;

fn symbol(name: &str) -> Option<&'static str> {
    Some(match name {
        "le" | "leq" => "≤",
        "ge" | "geq" => "≥",
        "ne" | "neq" => "≠",
        "approx" => "≈",
        "equiv" => "≡",
        "sim" => "∼",
        "cong" => "≅",
        "propto" => "∝",
        "times" => "×",
        "cdot" => "·",
        "div" => "÷",
        "pm" => "±",
        "mp" => "∓",
        "circ" => "∘",
        "degree" => "°",
        "infty" => "∞",
        "to" | "rightarrow" | "longrightarrow" => "→",
        "leftarrow" | "gets" => "←",
        "leftrightarrow" => "↔",
        "Rightarrow" | "implies" => "⇒",
        "Leftrightarrow" | "iff" => "⇔",
        "rightleftharpoons" => "⇌",
        "mapsto" => "↦",
        "uparrow" => "↑",
        "downarrow" => "↓",
        "in" => "∈",
        "notin" => "∉",
        "subset" => "⊂",
        "subseteq" => "⊆",
        "cup" => "∪",
        "cap" => "∩",
        "emptyset" | "varnothing" => "∅",
        "forall" => "∀",
        "exists" => "∃",
        "neg" => "¬",
        "land" | "wedge" => "∧",
        "lor" | "vee" => "∨",
        "angle" => "∠",
        "triangle" => "△",
        "perp" => "⊥",
        "parallel" => "∥",
        "mid" => "|",
        "sum" => "∑",
        "prod" => "∏",
        "int" => "∫",
        "partial" => "∂",
        "nabla" => "∇",
        "prime" => "′",
        "ell" => "ℓ",
        "ldots" | "cdots" | "dots" => "…",
        "alpha" => "α",
        "beta" => "β",
        "gamma" => "γ",
        "delta" => "δ",
        "epsilon" | "varepsilon" => "ε",
        "zeta" => "ζ",
        "eta" => "η",
        "theta" | "vartheta" => "θ",
        "iota" => "ι",
        "kappa" => "κ",
        "lambda" => "λ",
        "mu" => "μ",
        "nu" => "ν",
        "xi" => "ξ",
        "pi" => "π",
        "rho" => "ρ",
        "sigma" => "σ",
        "tau" => "τ",
        "upsilon" => "υ",
        "phi" | "varphi" => "φ",
        "chi" => "χ",
        "psi" => "ψ",
        "omega" => "ω",
        "Gamma" => "Γ",
        "Delta" => "Δ",
        "Theta" => "Θ",
        "Lambda" => "Λ",
        "Xi" => "Ξ",
        "Pi" => "Π",
        "Sigma" => "Σ",
        "Phi" => "Φ",
        "Psi" => "Ψ",
        "Omega" => "Ω",
        _ => return None,
    })
}

fn raised(c: char) -> Option<char> {
    Some(match c {
        '0'..='9' => ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'][c as usize - '0' as usize],
        '+' => '⁺',
        '-' => '⁻',
        '=' => '⁼',
        '(' => '⁽',
        ')' => '⁾',
        'n' => 'ⁿ',
        'i' => 'ⁱ',
        _ => return None,
    })
}

fn lowered(c: char) -> Option<char> {
    Some(match c {
        '0'..='9' => char::from_u32('₀' as u32 + (c as u32 - '0' as u32))?,
        '+' => '₊',
        '-' => '₋',
        '=' => '₌',
        '(' => '₍',
        ')' => '₎',
        _ => return None,
    })
}

/// A number or a single symbol reads without parentheses beside `/`, `√`, `^` or `_`.
fn operand(text: &str) -> String {
    let text = text.trim();
    let body = text.trim_start_matches('√');
    let number = body
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | ','));
    let single = body
        .chars()
        .skip(1)
        .all(|c| c == '′' || "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿⁱ".contains(c) || ('₀'..='₎').contains(&c));
    if number || single {
        text.to_owned()
    } else {
        format!("({text})")
    }
}

/// An index or a power in Unicode where every character has such a form, else as typed.
fn script(arg: &str, mark: char, form: fn(char) -> Option<char>) -> String {
    let arg = arg.trim();
    if mark == '^' && matches!(arg, "∘" | "°") {
        return "°".into();
    }
    arg.chars()
        .map(form)
        .collect::<Option<String>>()
        .unwrap_or_else(|| format!("{mark}{}", operand(arg)))
}

/// TeX up to the brace that closes the current group, or to the end. Braces themselves only
/// group, so they are not shown.
fn group(tex: &[char], at: &mut usize) -> String {
    let mut out = String::new();
    while let Some(&c) = tex.get(*at) {
        *at += 1;
        match c {
            '}' => break,
            '{' => out.push_str(&group(tex, at)),
            '^' => out.push_str(&script(&argument(tex, at), '^', raised)),
            '_' => out.push_str(&script(&argument(tex, at), '_', lowered)),
            '\\' => command(tex, at, &mut out),
            '~' | '&' => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// The next argument: a group, a command or one character.
fn argument(tex: &[char], at: &mut usize) -> String {
    while tex.get(*at).is_some_and(|c| c.is_whitespace()) {
        *at += 1;
    }
    let Some(&c) = tex.get(*at) else {
        return String::new();
    };
    *at += 1;
    match c {
        '{' => group(tex, at),
        '\\' => {
            let mut out = String::new();
            command(tex, at, &mut out);
            out
        }
        c => c.to_string(),
    }
}

/// How many spaces and line breaks `tex` starts with.
fn spaces(tex: &[char]) -> usize {
    tex.iter().take_while(|c| c.is_whitespace()).count()
}

/// `\\` between two rows reads `; `; with no row before or after it, it is only a space.
fn row_break(rest: &[char], out: &mut String) {
    let rest = &rest[spaces(rest)..];
    let last = rest.is_empty() || rest.starts_with(&['\\', 'e', 'n', 'd']);
    if last || out.trim().is_empty() {
        out.push(' ');
    } else {
        out.truncate(out.trim_end().len());
        out.push_str("; ");
    }
}

/// The command after a backslash.
fn command(tex: &[char], at: &mut usize, out: &mut String) {
    let start = *at;
    while tex.get(*at).is_some_and(char::is_ascii_alphabetic) {
        *at += 1;
    }
    if *at == start {
        // `\%` and `\{` are the character itself; `\,` and its kin are spaces.
        if let Some(&c) = tex.get(start) {
            *at += 1;
            match c {
                '\\' => row_break(&tex[*at..], out),
                ',' | ';' | ':' | ' ' => out.push(' '),
                '!' => (),
                c => out.push(c),
            }
        }
        return;
    }
    let name: String = tex[start..*at].iter().collect();
    if let Some(symbol) = symbol(&name) {
        out.push_str(symbol);
        return;
    }
    match name.as_str() {
        "frac" | "dfrac" | "tfrac" => {
            let top = operand(&argument(tex, at));
            let bottom = operand(&argument(tex, at));
            out.push_str(&format!("{top}/{bottom}"));
        }
        "sqrt" => {
            if tex.get(*at) == Some(&'[') {
                let from = *at + 1;
                let end = tex[from..].iter().position(|&c| c == ']');
                if let Some(end) = end {
                    let index = formula(&tex[from..from + end]);
                    out.push_str(&script(&index, '^', raised));
                    *at = from + end + 1;
                }
            }
            out.push('√');
            out.push_str(&operand(&argument(tex, at)));
        }
        "text" | "textbf" | "textit" | "mathrm" | "mathbf" | "mathit" | "mathbb"
        | "operatorname" | "ce" | "vec" | "overline" | "hat" | "bar" => {
            out.push_str(&argument(tex, at))
        }
        // A bare `.` after these is an invisible delimiter.
        "left" | "right" => *at += usize::from(tex.get(*at) == Some(&'.')),
        "begin" | "end" => {
            argument(tex, at);
            // A break after a system parts no rows of it.
            if name == "end" {
                let next = *at + spaces(&tex[*at..]);
                if tex[next..].starts_with(&['\\', '\\']) {
                    *at = next + 2;
                }
            }
            out.push(' ');
        }
        "quad" | "qquad" => out.push(' '),
        "displaystyle" | "limits" => (),
        other => {
            out.push_str(other);
            if tex.get(*at) == Some(&'{') {
                out.push_str(&format!("({})", argument(tex, at)));
            }
        }
    }
}

fn formula(tex: &[char]) -> String {
    let mut at = 0;
    let mut out = String::new();
    // A stray closing brace ends a group early; read on after it.
    while at < tex.len() {
        out.push_str(&group(tex, &mut at));
    }
    out
}

fn hold(out: &mut String, held: &mut Vec<String>, text: String) {
    out.extend(char::from_u32(HELD + held.len() as u32));
    held.push(text);
}

/// Where the `$` that closes the formula opened at `open` is, by the rules of the app's own
/// Markdown (`parseMarkdown.ts`), so that `$5 and $6` stays money.
fn dollar_end(text: &[char], open: usize) -> Option<usize> {
    let digit = |i: usize| text.get(i).is_some_and(char::is_ascii_digit);
    let first = *text.get(open + 1)?;
    if first.is_whitespace() || first == '$' || (open > 0 && digit(open - 1)) {
        return None;
    }
    let mut i = open + 1;
    while let Some(&c) = text.get(i) {
        match c {
            '\\' => i += 1,
            '\n' => return None,
            '$' => {
                let before = text[i - 1];
                return (!before.is_whitespace() && before != '\\' && !digit(i + 1)).then_some(i);
            }
            _ => (),
        }
        i += 1;
    }
    None
}

/// Copies Markdown outside code fences to `out`, with formulas made readable and held back
/// together with what CommonMark would read differently from the app: HTML, `_` and `a*b`.
fn prepare(text: &str, out: &mut String, held: &mut Vec<String>) {
    let text: Vec<char> = text.chars().collect();
    let alnum = |i: usize| text.get(i).is_some_and(|c| c.is_alphanumeric());
    let find = |from: usize, close: &[char]| {
        text.get(from..)?
            .windows(close.len())
            .position(|w| w == close)
            .map(|i| from + i)
    };
    let mut i = 0;
    while let Some(&c) = text.get(i) {
        let next = text.get(i + 1).copied();
        // `1991. ` at the start of a line is text here, not a list that loses its number.
        if c.is_ascii_digit()
            && text[..i]
                .iter()
                .rev()
                .take_while(|c| **c != '\n')
                .all(|c| *c == ' ')
        {
            let end = i + text[i..].iter().take_while(|c| c.is_ascii_digit()).count();
            out.extend(&text[i..end]);
            if matches!(text.get(end), Some('.' | ')')) {
                out.push('\\');
            }
            i = end;
            continue;
        }
        let opener: Option<&[char]> = match (c, next) {
            ('\\', Some('(')) => Some(&['\\', ')']),
            ('\\', Some('[')) => Some(&['\\', ']']),
            ('$', Some('$')) => Some(&['$', '$']),
            _ => None,
        };
        if let Some(close) = opener {
            if let Some(end) = find(i + 2, close) {
                hold(out, held, formula(&text[i + 2..end]));
                i = end + 2;
            } else {
                out.extend([c].iter().chain(next.as_ref()));
                i += 2;
            }
            continue;
        }
        match c {
            '\\' => {
                match next {
                    Some(n @ ('_' | '<')) => hold(out, held, n.into()),
                    n => out.extend([c].into_iter().chain(n)),
                }
                i += 2;
                continue;
            }
            '`' => {
                let end = text[i + 1..]
                    .iter()
                    .position(|c| matches!(c, '`' | '\n'))
                    .map(|n| i + 1 + n)
                    .filter(|&end| end > i + 1 && text[end] == '`');
                if let Some(end) = end {
                    out.extend(&text[i..=end]);
                    i = end + 1;
                    continue;
                }
                out.push(c);
            }
            '$' => {
                if let Some(end) = dollar_end(&text, i) {
                    hold(out, held, formula(&text[i + 1..end]));
                    i = end + 1;
                    continue;
                }
                out.push(c);
            }
            '<' | '_' => hold(out, held, c.into()),
            '*' if i > 0 && alnum(i - 1) && alnum(i + 1) => hold(out, held, c.into()),
            c => out.push(c),
        }
        i += 1;
    }
}

/// The words of a stem without its Markdown, formulas written out.
fn plain(stem: &str) -> String {
    let stem: String = stem.chars().filter(|&c| u32::from(c) < HELD).collect();
    let (mut source, mut prose, mut held) = (String::new(), String::new(), Vec::new());
    let mut fence = None;
    for line in stem.split_inclusive('\n') {
        let start = line.trim_start();
        let marker = ["```", "~~~"].into_iter().find(|m| start.starts_with(m));
        match (fence, marker) {
            (None, None) => prose.push_str(line),
            (None, Some(_)) => {
                prepare(&prose, &mut source, &mut held);
                prose.clear();
                source.push_str(line);
                fence = marker;
            }
            (Some(open), _) => {
                source.push_str(line);
                if marker == Some(open) {
                    fence = None;
                }
            }
        }
    }
    prepare(&prose, &mut source, &mut held);

    let mut out = String::new();
    for event in Parser::new_ext(
        &source,
        Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH,
    ) {
        match event {
            Event::Text(s) | Event::Code(s) | Event::Html(s) | Event::InlineHtml(s) => {
                out.push_str(&s)
            }
            // Marks inside a line join their words; everything else keeps them apart.
            Event::Start(Tag::Emphasis | Tag::Strong | Tag::Strikethrough | Tag::Link { .. })
            | Event::End(
                TagEnd::Emphasis | TagEnd::Strong | TagEnd::Strikethrough | TagEnd::Link,
            ) => {}
            _ => out.push(' '),
        }
    }
    out.chars()
        .map(|c| {
            u32::from(c)
                .checked_sub(HELD)
                .and_then(|n| held.get(n as usize))
                .cloned()
                .unwrap_or_else(|| c.into())
        })
        .collect()
}

/// One line of at most 200 characters, cut between words.
fn bounded(text: &str) -> String {
    let mut out = String::new();
    let mut count = 0;
    for word in text.split_whitespace() {
        count += usize::from(!out.is_empty()) + word.chars().count();
        if count > MAX_TITLE {
            break;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}

/// The title of a task card: its stem as plain text, or the topic's title when nothing of it
/// can be read.
pub(super) fn title(stem: &str, topic: &str) -> String {
    let title = bounded(&plain(stem));
    if title.chars().any(char::is_alphanumeric) {
        return title;
    }
    let fallback = bounded(topic);
    if fallback.is_empty() {
        topic.trim().chars().take(MAX_TITLE).collect()
    } else {
        fallback
    }
}
