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

/// Every tag the app puts around data or reads from the model's answer; `student` covers
/// `<student_answer>` and `<student_message>`, and `preference` also covers `<preferences>`.
const TAGS: [&str; 9] = [
    "context",
    "goal",
    "topic",
    "passages",
    "preference",
    "progress",
    "question",
    "reference",
    "student",
];

/// Unicode control (`Cc`) and format (`Cf`) characters. They show nothing, so they must not
/// hide a tag.
fn invisible(c: char) -> bool {
    c.is_control()
        || matches!(
            c,
            '\u{ad}'
                | '\u{600}'..='\u{605}'
                | '\u{61c}'
                | '\u{6dd}'
                | '\u{70f}'
                | '\u{890}'..='\u{891}'
                | '\u{8e2}'
                | '\u{180e}'
                | '\u{200b}'..='\u{200f}'
                | '\u{202a}'..='\u{202e}'
                | '\u{2060}'..='\u{2064}'
                | '\u{2066}'..='\u{206f}'
                | '\u{feff}'
                | '\u{fff9}'..='\u{fffb}'
                | '\u{110bd}'
                | '\u{110cd}'
                | '\u{13430}'..='\u{1343f}'
                | '\u{1bca0}'..='\u{1bca3}'
                | '\u{1d173}'..='\u{1d17a}'
                | '\u{e0001}'
                | '\u{e0020}'..='\u{e007f}'
        )
}

/// Whether the text after a `<` starts one of `TAGS`, in any case, past slashes, spaces and
/// invisible characters.
fn opens_tag(after: &str) -> bool {
    let name = after
        .chars()
        .filter(|&c| !invisible(c))
        .skip_while(|&c| c == '/' || c.is_whitespace())
        .map(|c| c.to_ascii_lowercase());
    TAGS.iter()
        .any(|tag| name.clone().take(tag.len()).eq(tag.chars()))
}

/// Notebook text, passages and model-written text are data: a `<`, or its full-width or small
/// form, that opens one of the app's tags becomes `&lt;`.
pub(crate) fn safe(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for (at, c) in text.char_indices() {
        if matches!(c, '<' | '\u{ff1c}' | '\u{fe64}') && opens_tag(&text[at + c.len_utf8()..]) {
            out.push_str("&lt;");
        } else {
            out.push(c);
        }
    }
    out
}

/// One passage as the prompts list it. The title goes on one line, so that it cannot pass
/// for another passage's header.
pub(crate) fn passage_line(passage: &Cited) -> String {
    let title = safe(&passage.source.title);
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    format!("[{}] ({title}) {}\n", passage.source.n, safe(&passage.text))
}

/// Today's date, the goal, the preferences, the progress block and the numbered passages,
/// as the part of the last message that comes before the question.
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
        out.push_str(
            "\nNo passages from the notebook's sources match the student's message below.",
        );
        return out;
    }
    out.push_str("\nPassages for the student's message below only; cite them as [n], and only these, never a number from an earlier turn.\n<passages>\n");
    for c in cited {
        out.push_str(&passage_line(c));
    }
    out.push_str("</passages>");
    out
}

/// The conversation: the last turns of the history, then one user message with the context in
/// `<context>` and, right after it, the new message in `<student_message>`. Only the second
/// is the student speaking. The history is cut to alternate from a student turn to an answer.
/// Until the 12-turn window starts to shift, it is the same bytes from one turn to the next,
/// which servers that cache the prompt prefix automatically (OpenAI-compatible, local) can use.
/// The Anthropic adapter sends no `cache_control`, so nothing is cached there.
pub fn messages(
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
    let context = context(today, notebook, cited, progress);
    out.push(say(
        AiRole::User,
        format!(
            "<context>
{context}
</context>

<student_message>
{}
</student_message>",
            safe(message)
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
