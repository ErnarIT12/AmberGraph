//! What the tutor sends to the model, and how its answer is read.

use super::chats::{Mode, Role, Source, Turn};
use super::notebook::{dedupe, MAX_PREFERENCE, MAX_PREFERENCES};
use super::Notebook;
use crate::ai::boundary::{invisible, safe, Boundary};
use crate::ai::{Message, Role as AiRole};
use crate::library::hybrid::Passage;
use uuid::Uuid;

const GROUNDING: &str = include_str!("grounding.md");
const TEACHER: &str = include_str!("teacher.md");
const REFERENCE: &str = include_str!("reference.md");

/// The instructions: the shared grounding rules, then the mode's.
pub fn system(mode: Mode) -> String {
    let rest = match mode {
        Mode::Tutor => TEACHER,
        Mode::Reference => REFERENCE,
    };
    format!("{GROUNDING}\n\n{rest}")
}

/// Most characters of one passage that go to the model.
const MAX_PASSAGE: usize = 1200;
/// Most characters of all passages together.
const MAX_PASSAGES: usize = 12_000;
/// Longest quote kept for display and in the chat file.
const MAX_QUOTE: usize = 300;
/// Turns of the conversation sent along; older ones are dropped.
const MAX_HISTORY: usize = 12;
/// Most characters of one earlier turn.
const MAX_TURN: usize = 4000;

/// A passage as the model sees it, next to the citation the app keeps.
pub struct Cited {
    pub source: Source,
    pub text: String,
}

fn cut(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

fn quote(text: &str) -> String {
    let text = text.trim();
    if text.chars().count() <= MAX_QUOTE {
        text.to_owned()
    } else {
        format!("{}…", cut(text, MAX_QUOTE).trim_end())
    }
}

/// A retrieved passage before numbering.
pub struct Found {
    pub document_id: Uuid,
    pub title: String,
    pub text: String,
    pub start_utf16: u32,
    pub end_utf16: u32,
    pub page: Option<u32>,
    pub page_end: Option<u32>,
}

impl Found {
    fn of(passage: Passage) -> Option<Self> {
        let hit = passage.hit.hit;
        Some(Self {
            document_id: Uuid::try_parse(&hit.document_id).ok()?,
            title: hit.title,
            text: passage.text,
            start_utf16: u32::try_from(hit.start_utf16).ok()?,
            end_utf16: u32::try_from(hit.end_utf16).ok()?,
            page: hit.page,
            page_end: hit.page_end,
        })
    }
}

/// Numbers the passages from 1 and applies the size caps; later passages that do not fit
/// are dropped.
pub fn cite(passages: Vec<Passage>) -> Vec<Cited> {
    number(passages.into_iter().filter_map(Found::of))
}

pub fn number(found: impl IntoIterator<Item = Found>) -> Vec<Cited> {
    let (mut cited, mut total) = (Vec::new(), 0);
    for f in found {
        let text = cut(f.text.trim(), MAX_PASSAGE);
        total += text.chars().count();
        if total > MAX_PASSAGES {
            break;
        }
        cited.push(Cited {
            source: Source {
                n: u32::try_from(cited.len() + 1).unwrap_or(u32::MAX),
                document_id: f.document_id,
                title: f.title,
                quote: quote(&text),
                start_utf16: f.start_utf16,
                end_utf16: f.end_utf16,
                page: f.page,
                page_end: f.page_end,
            },
            text,
        });
    }
    cited
}

/// Whether a line reads like the header of a passage, `[2] (…`.
fn like_a_header(line: &str) -> bool {
    let line = line.trim_start_matches(|c: char| c.is_whitespace() || invisible(c));
    let Some(number) = line.strip_prefix('[') else {
        return false;
    };
    let after = number.trim_start_matches(|c: char| c.is_ascii_digit());
    after.len() < number.len()
        && after
            .strip_prefix(']')
            .is_some_and(|rest| rest.trim_start().starts_with('('))
}

/// One passage as the prompts list it. The title goes on one line, and a later line of the
/// text that looks like a header gets a `| ` in front, so that only Amber numbers passages.
fn passage_line(passage: &Cited) -> String {
    let title = one_line(&passage.source.title);
    let mut out = format!("[{}] ({title}) ", passage.source.n);
    let breaks = |c| {
        matches!(
            c,
            '\n' | '\r' | '\u{b}' | '\u{c}' | '\u{85}' | '\u{2028}' | '\u{2029}'
        )
    };
    for (i, line) in passage.text.split_inclusive(breaks).enumerate() {
        if i > 0 && like_a_header(line) {
            out.push_str("| ");
        }
        out.push_str(line);
    }
    out
}

/// The numbered passages in their data tag.
pub(crate) fn passages_block(boundary: &Boundary, cited: &[Cited]) -> String {
    let lines: Vec<String> = cited.iter().map(passage_line).collect();
    boundary.block("passages", &lines.join("\n"))
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Today's date, the goal, the preferences, the progress block and the numbered passages,
/// as the part of the last message that comes before the question.
fn context(
    boundary: &Boundary,
    today: &str,
    notebook: &Notebook,
    cited: &[Cited],
    progress: &str,
) -> String {
    // Each field stays on its line, so that it cannot write the next one.
    let field = |text: &str| safe(&one_line(text));
    let mut out = format!("Today: {today}\n");
    out.push_str(&format!(
        "Goal: {}\n",
        match notebook.goal.trim() {
            "" => "not set".to_owned(),
            goal => field(goal),
        }
    ));
    out.push_str(&format!(
        "Exam date: {}\n",
        field(notebook.exam_date.as_deref().unwrap_or("not set"))
    ));
    if notebook.preferences.is_empty() {
        out.push_str("Student preferences: none known yet\n");
    } else {
        out.push_str("Student preferences:\n");
        for preference in &notebook.preferences {
            out.push_str(&format!("- {}\n", field(preference)));
        }
    }
    if !progress.is_empty() {
        out.push_str(&format!(
            "\nThe student's memory of this notebook's concepts.\n{}\n",
            boundary.block("progress", progress)
        ));
    }
    if cited.is_empty() {
        out.push_str(
            "\nNo passages from the notebook's sources match the student's message below.",
        );
        return out;
    }
    out.push_str("\nPassages for the student's message below only; cite them as [n], and only these, never a number from an earlier turn.\n");
    out.push_str(&passages_block(boundary, cited));
    out
}

/// The conversation: the last turns of the history, then one user message with the context in
/// `<context>` and, right after it, the new message in `<student_message>`. Only the second
/// is the student speaking. Both tags carry the code of `boundary`, new for each request, and
/// only the last message has them. The history is cut to alternate from a student turn to an
/// answer. Until the 12-turn window starts to shift, it is the same bytes from one turn to the
/// next, which servers that cache the prompt prefix automatically (OpenAI-compatible, local)
/// can use.
/// The Anthropic adapter sends no `cache_control`, so nothing is cached there.
pub fn messages(
    boundary: &Boundary,
    today: &str,
    notebook: &Notebook,
    cited: &[Cited],
    history: &[Turn],
    message: &str,
    progress: &str,
) -> Vec<Message> {
    let say = |role, content: String| Message { role, content };
    let mut out = Vec::new();
    let from = history.len().saturating_sub(MAX_HISTORY);
    for turn in &history[from..] {
        let text = cut(turn.text.trim(), MAX_TURN);
        if text.is_empty() {
            continue;
        }
        // An earlier answer can hold a tag the app showed as text; sent back, it opens nothing.
        let (role, text) = match turn.role {
            Role::User => (AiRole::User, text),
            Role::Tutor => (AiRole::Assistant, safe(&text)),
        };
        out.push(say(role, text));
    }
    // A window that starts with an answer, or ends with a message nobody answered (an edited
    // chat file), would be merged or dropped by the AI layer; leave them out here.
    let first = out.iter().position(|m| m.role == AiRole::User);
    out.drain(..first.unwrap_or(out.len()));
    while out.last().is_some_and(|m| m.role == AiRole::User) {
        out.pop();
    }
    let context = context(boundary, today, notebook, cited, progress);
    out.push(say(
        AiRole::User,
        format!(
            "{}\n\n{}\n\n{}",
            boundary.notice(),
            boundary.around("context", &format!("\n{context}\n")),
            boundary.block("student_message", message)
        ),
    ));
    out
}

// ---------------------------------------------------------------- preferences

const OPEN: &str = "<preference>";
const CLOSE: &str = "</preference>";
// A longer block is ordinary answer text, even if a closing tag eventually arrives.
const MAX_PREFERENCE_BLOCK: usize = 512;

/// Reads the model's stream: passes the text through and takes out `<preference>…</preference>`
/// so the student never sees it. Text that might start a tag is held back until it is clear.
#[derive(Default)]
pub struct Preferences {
    pending: String,
    inside: bool,
    pub found: Vec<String>,
}

impl Preferences {
    /// Feeds a piece of the answer; returns the text that is safe to show now.
    pub fn push(&mut self, piece: &str) -> String {
        self.pending.push_str(piece);
        let mut shown = String::new();
        loop {
            if self.inside {
                // A closer may end at the very edge of the window, even across chunks.
                let limit = self
                    .pending
                    .char_indices()
                    .nth(MAX_PREFERENCE_BLOCK + CLOSE.len());
                let window = &self.pending[..limit.map_or(self.pending.len(), |(at, _)| at)];
                let end = window.find(CLOSE);
                let again = window
                    .find(OPEN)
                    .filter(|&at| end.is_none_or(|end| at < end));
                if let Some(again) = again {
                    // A second opener first: the outer one started no block.
                    shown.push_str(OPEN);
                    shown.extend(self.pending.drain(..again));
                } else if let Some(end) = end {
                    let text = preference(&self.pending[..end]);
                    if !text.is_empty() {
                        self.found.push(text);
                    }
                    self.pending.drain(..end + CLOSE.len());
                } else if limit.is_none() {
                    return shown;
                } else {
                    shown.push_str(OPEN);
                }
                self.inside = false;
            } else if let Some(start) = self.pending.find(OPEN) {
                shown.extend(self.pending.drain(..start));
                self.pending.drain(..OPEN.len());
                self.inside = true;
            } else {
                // Keep the longest tail that could still grow into the opening tag.
                let keep = (1..OPEN.len())
                    .rev()
                    .find(|&n| self.pending.ends_with(&OPEN[..n]))
                    .unwrap_or(0);
                let at = self.pending.len() - keep;
                shown.extend(self.pending.drain(..at));
                return shown;
            }
        }
    }

    /// The end of the answer: whatever was held back is text after all, unless the answer was
    /// `cut_short` (stopped, or out of tokens). Then it may be half a note to the app, and is
    /// dropped.
    pub fn finish(&mut self, cut_short: bool) -> String {
        let rest = std::mem::take(&mut self.pending);
        match (std::mem::take(&mut self.inside), cut_short) {
            (_, true) => String::new(),
            (true, false) => format!("{OPEN}{rest}"),
            (false, false) => rest,
        }
    }
}

fn preference(text: &str) -> String {
    cut(&one_line(text), MAX_PREFERENCE)
}

/// `existing` plus the new preferences that are not there yet, at most 20 in all.
pub fn merge_preferences(existing: &[String], found: &[String]) -> Vec<String> {
    let mut all = dedupe(&[existing, found].concat());
    all.truncate(MAX_PREFERENCES);
    all
}
