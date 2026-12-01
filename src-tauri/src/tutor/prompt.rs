//! What the tutor sends to the model, and how its answer is read.

use super::chats::{Mode, Role, Source, Turn};
use super::notebook::{dedupe, MAX_PREFERENCE, MAX_PREFERENCES};
use super::Notebook;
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
            },
            text,
        });
    }
    cited
}

/// Notebook text and passages are data: the `<` of any tag the app uses as a delimiter, or
/// reads from the model, becomes `&lt;`, whatever its case and spacing.
pub(super) fn safe(text: &str) -> String {
    let mut parts = text.split('<');
    let mut out = String::from(parts.next().unwrap_or_default());
    for part in parts {
        let name = part.trim_start_matches(|c: char| c == '/' || c.is_whitespace());
        let control = ["passages", "preference", "progress"].iter().any(|tag| {
            name.get(..tag.len())
                .is_some_and(|head| head.eq_ignore_ascii_case(tag))
        });
        out.push_str(if control { "&lt;" } else { "<" });
        out.push_str(part);
    }
    out
}

/// Today's date, the goal, the preferences, the progress block and the numbered passages,
/// as one message.
fn context(today: &str, notebook: &Notebook, cited: &[Cited], progress: &str) -> String {
    let mut out = format!("Today: {today}\n");
    out.push_str(&format!(
        "Goal: {}\n",
        match notebook.goal.trim() {
            "" => "not set".to_owned(),
            goal => safe(goal),
        }
    ));
    out.push_str(&format!(
        "Exam date: {}\n",
        notebook.exam_date.as_deref().unwrap_or("not set")
    ));
    if notebook.preferences.is_empty() {
        out.push_str("Student preferences: none known yet\n");
    } else {
        out.push_str("Student preferences:\n");
        for preference in &notebook.preferences {
            out.push_str(&format!("- {}\n", safe(preference)));
        }
    }
    if !progress.is_empty() {
        out.push_str(&format!(
            "\nThe student's memory of this notebook's concepts.\n<progress>\n{progress}\n</progress>\n"
        ));
    }
    if cited.is_empty() {
        out.push_str("\nNo passages from the notebook's sources match this message.");
        return out;
    }
    out.push_str("\nPassages for the next message only; cite them as [n].\n<passages>\n");
    for c in cited {
        out.push_str(&format!(
            "[{}] ({}) {}\n",
            c.source.n,
            safe(&c.source.title),
            safe(&c.text)
        ));
    }
    out.push_str("</passages>");
    out
}

/// The conversation: context, the last turns of the history, then the new message.
pub fn messages(
    today: &str,
    notebook: &Notebook,
    cited: &[Cited],
    history: &[Turn],
    message: &str,
    progress: &str,
) -> Vec<Message> {
    let say = |role, content: String| Message { role, content };
    let mut out = vec![say(AiRole::User, context(today, notebook, cited, progress))];
    let from = history.len().saturating_sub(MAX_HISTORY);
    for turn in &history[from..] {
        let text = cut(turn.text.trim(), MAX_TURN);
        if text.is_empty() {
            continue;
        }
        let role = match turn.role {
            Role::User => AiRole::User,
            Role::Tutor => AiRole::Assistant,
        };
        out.push(say(role, text));
    }
    out.push(say(AiRole::User, message.to_owned()));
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
                if let Some(end) = window.find(CLOSE) {
                    let text = one_line(&self.pending[..end]);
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

    /// The end of the answer: whatever was held back is text after all.
    pub fn finish(&mut self) -> String {
        let rest = std::mem::take(&mut self.pending);
        if std::mem::take(&mut self.inside) {
            format!("{OPEN}{rest}")
        } else {
            rest
        }
    }
}

fn one_line(text: &str) -> String {
    cut(
        &text.split_whitespace().collect::<Vec<_>>().join(" "),
        MAX_PREFERENCE,
    )
}

/// `existing` plus the new preferences that are not there yet, at most 20 in all.
pub fn merge_preferences(existing: &[String], found: &[String]) -> Vec<String> {
    let mut all = dedupe(&[existing, found].concat());
    all.truncate(MAX_PREFERENCES);
    all
}
