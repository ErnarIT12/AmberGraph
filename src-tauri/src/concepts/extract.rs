//! Concept extraction: split a source into parts, ask the default model for concepts in each,
//! check every quote against the source, merge duplicates and keep a draft.
//! See docs/architecture/concepts.md.

use super::{
    draft,
    locate::{self, utf16_offset},
    prompt::{self, Raw},
    title_key, Candidate, Concept, ConceptError, Draft, Error, ExtractEvent, ExtractionPlan,
    PlanProvider, Result,
};
use crate::ai::{
    self,
    boundary::{safe, Boundary},
    ChatOptions, ChatRequest, ChatWithOptions, Completion, Engine, Message, ResponseFormat, Role,
    StopReason,
};
use crate::library::BookText;
use std::{
    collections::HashSet,
    ops::Range,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{ipc::Channel, State};
use tokio::sync::Notify;
use uuid::Uuid;

/// Longest part sent in one request, in characters.
const MAX_PART_CHARS: usize = 12_000;
/// Titles shown to the model as already known.
const MAX_KNOWN: usize = 150;
const SENTENCE_END: [char; 4] = ['.', '!', '?', '…'];

// ---- parts -------------------------------------------------------------------------------

/// Byte offset where the note body starts: after a leading `---` frontmatter block, the
/// same rule the library index uses. Zero when there is none.
pub(super) fn body_start(text: &str) -> usize {
    let mut lines = text.split_inclusive('\n');
    let Some(opening) = lines.next().filter(|l| l.trim_end() == "---") else {
        return 0;
    };
    let mut offset = opening.len();
    for line in lines {
        offset += line.len();
        if line.trim_end() == "---" {
            return offset;
        }
    }
    0
}

fn is_heading(line: &str) -> bool {
    let line = line.trim_start();
    let hashes = line.chars().take_while(|&c| c == '#').count();
    (1..=6).contains(&hashes) && line[hashes..].starts_with(char::is_whitespace)
}

/// Consecutive ranges covering `text[start..]`, cut before headings and after blank lines.
fn blocks(text: &str, start: usize) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let (mut block, mut offset) = (start, start);
    let (mut has_text, mut after_blank) = (false, false);
    for line in text[start..].split_inclusive('\n') {
        let blank = line.trim().is_empty();
        if has_text && !blank && (after_blank || is_heading(line)) {
            out.push(block..offset);
            block = offset;
            has_text = false;
        }
        has_text |= !blank;
        after_blank = blank;
        offset += line.len();
    }
    if offset > block {
        out.push(block..offset);
    }
    out
}

/// Where to cut `head`, a stretch of an over-long paragraph: after a sentence end in its
/// second half, else after the last whitespace, else at the end.
fn cut_point(head: &str) -> usize {
    let half = head.len() / 2;
    let (mut sentence, mut space) = (None, None);
    let mut prev = ' ';
    for (i, c) in head.char_indices() {
        let end = i + c.len_utf8();
        if c.is_whitespace() && i > 0 {
            space = Some(end);
        }
        let ends =
            matches!(c, '。' | '！' | '？') || (c.is_whitespace() && SENTENCE_END.contains(&prev));
        if ends && i >= half {
            sentence = Some(end);
        }
        prev = c;
    }
    sentence.or(space).unwrap_or(head.len())
}

fn cut_long(text: &str, range: Range<usize>, out: &mut Vec<Range<usize>>) {
    let mut start = range.start;
    while let Some((limit, _)) = text[start..range.end].char_indices().nth(MAX_PART_CHARS) {
        let cut = start + cut_point(&text[start..start + limit]);
        out.push(start..cut);
        start = cut;
    }
    out.push(start..range.end);
}

/// Byte ranges of the parts of the body. They follow each other without gaps and cover it
/// completely: at most 12,000 characters each, cut at headings and blank lines, small
/// neighbours merged, an over-long paragraph cut at a sentence end or whitespace.
pub(super) fn split(text: &str) -> Vec<Range<usize>> {
    let start = body_start(text);
    if text[start..].trim().is_empty() {
        return Vec::new();
    }
    let mut pieces = Vec::new();
    for block in blocks(text, start) {
        cut_long(text, block, &mut pieces);
    }
    let mut parts: Vec<Range<usize>> = Vec::new();
    let mut size = 0;
    for piece in pieces {
        let chars = text[piece.clone()].chars().count();
        match parts.last_mut() {
            Some(last)
                if chars + size <= MAX_PART_CHARS || text[piece.clone()].trim().is_empty() =>
            {
                last.end = piece.end;
                size += chars;
            }
            _ => {
                parts.push(piece);
                size = chars;
            }
        }
    }
    parts
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

// ---- reading the answers -----------------------------------------------------------------

/// Byte range in the full text of `quote`: in the part first, then anywhere in the body.
/// A quote copied from sanitised text is also tried with its `<` back.
fn locate_quote(text: &str, body: usize, part: &Range<usize>, quote: &str) -> Option<Range<usize>> {
    let shifted = |found: Range<usize>, by: usize| found.start + by..found.end + by;
    let find = |quote: &str| {
        locate::find(&text[part.clone()], quote)
            .map(|f| shifted(f, part.start))
            .or_else(|| locate::find(&text[body..], quote).map(|f| shifted(f, body)))
    };
    find(quote).or_else(|| {
        quote
            .contains("&lt;")
            .then(|| find(&quote.replace("&lt;", "<")))?
    })
}

/// Candidates whose quote is in the source, and how many were dropped because it is not.
/// `body` and `part` are places in the text of `book`, which is `note` without page markers;
/// the offsets of a candidate are places in `note`.
fn candidates(
    raws: Vec<Raw>,
    note: &str,
    book: &BookText,
    body: usize,
    part: &Range<usize>,
    index: u32,
) -> (Vec<Candidate>, u32) {
    let (mut found, mut skipped) = (Vec::new(), 0);
    for raw in raws {
        let key = title_key(&raw.title);
        if key.is_empty() {
            continue;
        }
        let Some(range) = locate_quote(book.text(), body, part, &raw.quote) else {
            skipped += 1;
            continue;
        };
        let mut seen = HashSet::from([key]);
        let requires = raw
            .requires
            .into_iter()
            .filter(|title| seen.insert(title_key(title)) && !title_key(title).is_empty())
            .collect();
        found.push(Candidate {
            key: Uuid::new_v4().to_string(),
            title: raw.title,
            definition: raw.definition,
            quote: book.text()[range.clone()].to_owned(),
            start: utf16_offset(note, book.raw_bytes(range.clone()).start),
            end: utf16_offset(note, book.raw_bytes(range).end),
            requires,
            part: index,
            existing: None,
            duplicate: false,
        });
    }
    (found, skipped)
}

/// Marks a candidate that matches a confirmed concept, and whether that concept already
/// cites this passage of this note.
fn annotate(candidate: &mut Candidate, key: &str, existing: &[Concept], note: Uuid) {
    let same = |title: &String| title_key(title) == key;
    let Some(concept) = existing
        .iter()
        .filter(|c| c.task.is_none())
        .find(|c| same(&c.title) || c.aliases.iter().any(same))
    else {
        return;
    };
    candidate.existing = Some(concept.id);
    candidate.duplicate = concept
        .sources
        .iter()
        .any(|a| a.note == note && a.start < candidate.end && candidate.start < a.end);
}

/// Adds `found` to the run's candidates. A title already in the run keeps its first quote and
/// gains the new `requires`. Returns the candidates that are new.
pub(super) fn merge(
    run: &mut Vec<Candidate>,
    existing: &[Concept],
    note: Uuid,
    found: Vec<Candidate>,
) -> Vec<Candidate> {
    let mut added = Vec::new();
    for mut candidate in found {
        let key = title_key(&candidate.title);
        if let Some(first) = run.iter_mut().find(|c| title_key(&c.title) == key) {
            for title in candidate.requires {
                if !first
                    .requires
                    .iter()
                    .any(|t| title_key(t) == title_key(&title))
                {
                    first.requires.push(title);
                }
            }
            continue;
        }
        annotate(&mut candidate, &key, existing, note);
        run.push(candidate.clone());
        added.push(candidate);
    }
    added
}

/// Titles to show the model: those found earlier in this run, newest first, then the
/// confirmed concepts. At most 150.
pub(super) fn known_titles(run: &[Candidate], existing: &[Concept]) -> Vec<String> {
    let mut seen = HashSet::new();
    run.iter()
        .rev()
        .map(|c| &c.title)
        .chain(
            existing
                .iter()
                .filter(|c| c.task.is_none())
                .map(|c| &c.title),
        )
        .filter(|title| {
            let key = title_key(title);
            !key.is_empty() && seen.insert(key)
        })
        .take(MAX_KNOWN)
        .cloned()
        .collect()
}

// ---- asking the model --------------------------------------------------------------------

/// Why a part ended without an answer.
pub(crate) enum Stop {
    Cancelled,
    Failed(Error),
}

/// Errors that would repeat for every part.
fn fatal(error: &Error) -> bool {
    use ai::Error::*;
    matches!(
        error,
        Error::Ai(
            NoModel
                | MissingKey
                | InvalidKey
                | Billing
                | ModelNotFound
                | KeychainUnavailable
                | Offline
                | UnknownProvider
                | BadRequest
                | InvalidUrl
                | InvalidKeyFormat
                | InvalidInput
        )
    )
}

pub(crate) struct Model<'a> {
    pub engine: &'a Arc<Engine>,
    pub system: &'a str,
    pub provider: &'a str,
    pub model: &'a str,
    pub request_id: &'a str,
    pub cancel: &'a Notify,
}

fn concept_format() -> ResponseFormat {
    ResponseFormat::JsonSchema {
        schema: serde_json::json!({
            "type": "object",
            "properties": {
                "concepts": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "definition": {"type": "string"},
                        "quote": {"type": "string"},
                        "requires": {"type": "array", "items": {"type": "string"}}
                    },
                    "required": ["title", "definition", "quote", "requires"],
                    "additionalProperties": false
                }}
            },
            "required": ["concepts"],
            "additionalProperties": false
        }),
    }
}

/// The next weaker format to try after the provider rejected `format` with a 400: whether a
/// schema is accepted depends on the model and route. A plain object is the step below a schema
/// only where the provider takes both.
fn step_down(provider: &str, format: &ResponseFormat) -> Option<ResponseFormat> {
    match format {
        ResponseFormat::JsonSchema { .. } if ai::takes_object_and_schema(provider) => {
            Some(ResponseFormat::JsonObject)
        }
        _ => None,
    }
}

impl Model<'_> {
    async fn attempt(
        &self,
        messages: Vec<Message>,
        format: Option<&ResponseFormat>,
    ) -> std::result::Result<Completion, Stop> {
        let chat = ChatRequest {
            provider: Some(self.provider.to_owned()),
            model: Some(self.model.to_owned()),
            messages,
            system: Some(self.system.to_owned()),
        };
        let request = ChatWithOptions {
            chat,
            options: ChatOptions {
                response_format: format.cloned(),
                ..Default::default()
            },
        };
        let done = tokio::select! {
            biased;
            () = self.cancel.notified() => return Err(Stop::Cancelled),
            done = self.engine.complete(request, self.request_id) => done,
        };
        let done = done.map_err(|e| Stop::Failed(e.into()))?;
        match done.stop_reason {
            StopReason::Cancelled => Err(Stop::Cancelled),
            StopReason::Refused => Err(Stop::Failed(ConceptError::Refused.into())),
            _ => Ok(done),
        }
    }

    /// Like `attempt`, but a 400 for a request carrying a `response_format` steps the format
    /// down (schema, object, none) and tries again. The lower level stays in `format`, so the
    /// rest of the run starts there. A 400 without any format is returned as it is.
    async fn attempt_stepping(
        &self,
        messages: &[Message],
        format: &mut Option<ResponseFormat>,
    ) -> std::result::Result<Completion, Stop> {
        loop {
            let result = self.attempt(messages.to_vec(), format.as_ref()).await;
            match (&result, format.as_ref()) {
                (Err(Stop::Failed(Error::Ai(ai::Error::BadRequest))), Some(current)) => {
                    *format = step_down(self.provider, current);
                }
                _ => return result,
            }
        }
    }

    /// What `parse` reads from the model's answer to `message`. An unreadable or cut-off
    /// answer is retried once with a request for valid JSON.
    pub async fn ask<T>(
        &self,
        message: String,
        parse: impl Fn(&str) -> Option<T>,
    ) -> std::result::Result<T, Stop> {
        self.ask_with_format(message, &mut None, parse).await
    }

    pub(crate) async fn ask_with_format<T>(
        &self,
        message: String,
        format: &mut Option<ResponseFormat>,
        parse: impl Fn(&str) -> Option<T>,
    ) -> std::result::Result<T, Stop> {
        self.ask_with_hint(message, format, prompt::RETRY, parse)
            .await
    }

    /// Retry with the caller's instructions for repairing an unreadable answer.
    pub(crate) async fn ask_with_hint<T>(
        &self,
        message: String,
        format: &mut Option<ResponseFormat>,
        retry_hint: &str,
        parse: impl Fn(&str) -> Option<T>,
    ) -> std::result::Result<T, Stop> {
        let readable = |done: &Completion| {
            (done.stop_reason != StopReason::MaxTokens)
                .then(|| parse(&done.text))
                .flatten()
        };
        let say = |role, content: &str| Message {
            role,
            content: content.to_owned(),
        };
        let mut messages = vec![say(Role::User, &message)];
        let first = self.attempt_stepping(&messages, format).await?;
        if let Some(found) = readable(&first) {
            return Ok(found);
        }
        if !first.text.trim().is_empty() {
            messages.push(say(Role::Assistant, &safe(&first.text)));
        }
        let hint = if first.stop_reason == StopReason::MaxTokens {
            format!("The answer reached the token limit. Write a shorter, complete answer. {retry_hint}")
        } else {
            retry_hint.to_owned()
        };
        messages.push(say(Role::User, &hint));
        let second = self.attempt_stepping(&messages, format).await?;
        readable(&second).ok_or(Stop::Failed(ConceptError::UnreadableAnswer.into()))
    }
}

// ---- the run -----------------------------------------------------------------------------

struct Active {
    document: Uuid,
    request_id: String,
    cancel: Arc<Notify>,
}

static ACTIVE: Mutex<Vec<Active>> = Mutex::new(Vec::new());

/// Holds a document's place among the running extractions until dropped.
struct Registration(Uuid);

impl Drop for Registration {
    fn drop(&mut self) {
        crate::sync::lock(&ACTIVE).retain(|a| a.document != self.0);
    }
}

fn register(document: Uuid, request_id: &str) -> Result<(Registration, Arc<Notify>)> {
    let mut active = crate::sync::lock(&ACTIVE);
    if active.iter().any(|a| a.document == document) {
        return Err(ConceptError::Busy.into());
    }
    let cancel = Arc::new(Notify::new());
    active.push(Active {
        document,
        request_id: request_id.to_owned(),
        cancel: cancel.clone(),
    });
    Ok((Registration(document), cancel))
}

/// Whether an extraction of this note is running.
pub(super) fn is_running(note: Uuid) -> bool {
    crate::sync::lock(&ACTIVE)
        .iter()
        .any(|a| a.document == note)
}

/// Ends the request being run and every later one. Unknown ids are ignored.
pub(super) fn cancel(request_id: &str) {
    for run in crate::sync::lock(&ACTIVE)
        .iter()
        .filter(|a| a.request_id == request_id)
    {
        run.cancel.notify_one();
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// Extracts concepts from `text` part by part, saving the draft in `drafts` after each part.
/// A cancelled run returns its draft with `finished: false`; a run stopped by an error that
/// would repeat for every part returns the error. Both save the draft only once a part has
/// finished, so an earlier draft survives a run that never got going.
pub(super) async fn run(
    engine: &Arc<Engine>,
    drafts: &Path,
    document: Uuid,
    text: &str,
    existing: &[Concept],
    request_id: &str,
    emit: impl Fn(ExtractEvent) + Send + Sync,
) -> Result<Draft> {
    if request_id.is_empty() || request_id.len() > 128 {
        return Err(ConceptError::InvalidInput.into());
    }
    let (_registration, cancel) = register(document, request_id)?;
    let (provider, model) = engine
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    let asker = Model {
        engine,
        system: prompt::SYSTEM,
        provider: &provider,
        model: &model,
        request_id,
        cancel: &cancel,
    };
    // The model reads the note without page markers.
    let book = BookText::from_note(text);
    let clean = book.text();
    let (body, parts) = (body_start(clean), split(clean));
    let mut format = Some(concept_format());
    let mut draft = Draft {
        document_id: document,
        candidates: Vec::new(),
        skipped: 0,
        parts: count(parts.len()),
        failed_parts: Vec::new(),
        finished: false,
        provider: provider.clone(),
        model: model.clone(),
        created_at: now(),
    };
    emit(ExtractEvent::Started { parts: draft.parts });
    for (index, range) in parts.iter().enumerate() {
        let index = count(index);
        emit(ExtractEvent::Part { index });
        let known = known_titles(&draft.candidates, existing);
        let message = prompt::user_message(&Boundary::new(), &known, &clean[range.clone()]);
        match asker
            .ask_with_format(message, &mut format, prompt::parse)
            .await
        {
            Ok(raws) => {
                let (found, skipped) = candidates(raws, text, &book, body, range, index);
                draft.skipped += skipped;
                let items = merge(&mut draft.candidates, existing, document, found);
                emit(ExtractEvent::Candidates { items });
            }
            // Before any part has finished there is nothing new to keep: an earlier draft stays.
            Err(Stop::Cancelled) => {
                if index > 0 {
                    draft::save(drafts, &draft)?;
                }
                return Ok(draft);
            }
            Err(Stop::Failed(error)) if fatal(&error) => {
                if index > 0 {
                    draft::save(drafts, &draft)?;
                }
                return Err(error);
            }
            Err(Stop::Failed(error)) => {
                draft.failed_parts.push(index);
                emit(ExtractEvent::PartFailed { index, error });
            }
        }
        draft::save(drafts, &draft)?;
    }
    draft.finished = true;
    draft::save(drafts, &draft)?;
    emit(ExtractEvent::Done {
        found: count(draft.candidates.len()),
        skipped: draft.skipped,
        failed_parts: draft.failed_parts.clone(),
    });
    Ok(draft)
}

// ---- commands ----------------------------------------------------------------------------

/// What an extraction would send and where, for the consent sheet.
pub(super) fn plan(text: &str, default: Option<(String, String)>) -> ExtractionPlan {
    let book = BookText::from_note(text);
    let text = book.text();
    let words = text[body_start(text)..].split_whitespace().count();
    let default = default.and_then(|(id, model)| {
        let (name, local) = ai::provider_summary(&id)?;
        Some((
            PlanProvider {
                id,
                name: name.to_owned(),
                local,
            },
            model,
        ))
    });
    let (provider, model) = default.unzip();
    ExtractionPlan {
        words: count(words),
        parts: count(split(text).len()),
        provider,
        model,
    }
}

async fn read(app: tauri::AppHandle, id: Uuid) -> Result<(String, PathBuf)> {
    Ok(
        crate::library::blocking(app, move |lib| Ok((lib.note_text(id)?, lib.vault_root()?)))
            .await?,
    )
}

#[tauri::command]
pub async fn plan_extraction(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    document_id: Uuid,
) -> Result<ExtractionPlan> {
    let (text, _) = read(app, document_id).await?;
    Ok(plan(
        &text,
        ai.default_model().map(|d| (d.provider, d.model)),
    ))
}

#[tauri::command]
pub async fn extract_concepts(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    document_id: Uuid,
    request_id: String,
    on_event: Channel<ExtractEvent>,
) -> Result<Draft> {
    let drafts = draft::dir(&app)?;
    let (text, vault) = read(app, document_id).await?;
    let existing = tauri::async_runtime::spawn_blocking(move || super::store::load_all(&vault))
        .await
        .map_err(|_| crate::library::Error::Worker)??;
    run(
        ai.inner(),
        &drafts,
        document_id,
        &text,
        &existing,
        &request_id,
        move |event| {
            let _ = on_event.send(event);
        },
    )
    .await
}

#[tauri::command]
pub async fn cancel_extraction(request_id: String) {
    cancel(&request_id);
}

#[tauri::command]
pub async fn load_concept_draft(app: tauri::AppHandle, document_id: Uuid) -> Result<Option<Draft>> {
    draft::load(&draft::dir(&app)?, document_id)
}

#[tauri::command]
pub async fn discard_concept_draft(app: tauri::AppHandle, document_id: Uuid) -> Result<()> {
    if is_running(document_id) {
        return Err(ConceptError::Busy.into());
    }
    draft::remove(&draft::dir(&app)?, document_id)
}
