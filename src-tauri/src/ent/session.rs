//! The open test of a notebook, driven by a passed-in clock (Unix milliseconds) and saved after
//! every change. There are no timers: every call first moves the session to the given time.
use super::{
    attempt::{tasks, Attempt, AttemptItem, Mode, Pauses, TaskResult},
    blueprint::Subject,
    model::{require, Content, Item, SCHEMA},
    scoring::{score, Answer},
    store,
    view::SessionView,
};
use crate::tutor::{Result, TutorError};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, path::Path};
use uuid::Uuid;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct TaskState {
    /// Absent while unanswered.
    pub answer: Option<Answer>,
    pub flagged: bool,
    pub elapsed_ms: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Session {
    pub schema: u8,
    /// Becomes the id of the attempt.
    pub id: Uuid,
    pub subject: Subject,
    pub mode: Mode,
    /// Owned snapshot, independent of the bank.
    pub items: Vec<Item>,
    /// By task id; tasks nothing happened to are absent.
    pub tasks: BTreeMap<Uuid, TaskState>,
    pub started: u64,
    /// The time allowed; absent for an untimed test.
    pub limit_ms: Option<u64>,
    /// Time the test has run, pauses not counted.
    pub ran_ms: u64,
    /// The clock at the last saved call.
    pub clock: u64,
    pub paused: bool,
    pub pauses: Pauses,
}

#[derive(Clone, Debug)]
pub enum Action {
    Get,
    Answer {
        task: Uuid,
        answer: Answer,
    },
    Flag {
        task: Uuid,
        flagged: bool,
    },
    /// The task was on screen for `elapsed_ms` more.
    Time {
        task: Uuid,
        elapsed_ms: u64,
    },
    Pause,
    Resume,
    Submit,
}

/// What a session call leaves behind.
#[derive(Debug, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum State {
    None,
    /// The session file cannot be used; it can only be discarded.
    Damaged,
    Open {
        session: Box<SessionView>,
    },
    /// Submitted, by this call or before it. A call that arrives after the deadline ends up
    /// here and changes no answer.
    Finished {
        attempt: u64,
    },
}

pub(super) fn blank(answer: &Answer) -> bool {
    match answer {
        Answer::Single(selected) => selected.is_none(),
        Answer::Matching(selected) => selected.iter().all(Option::is_none),
        Answer::Multiple(selected) => selected.is_empty(),
    }
}

fn unanswered(content: &Content) -> Answer {
    match content {
        Content::Single { .. } | Content::Context { .. } => Answer::Single(None),
        Content::Matching { .. } => Answer::Matching([None; 2]),
        Content::Multiple { .. } => Answer::Multiple(Vec::new()),
    }
}

impl Session {
    pub fn new(
        subject: Subject,
        mode: Mode,
        items: Vec<Item>,
        limit_ms: Option<u64>,
        now: u64,
    ) -> Self {
        Self {
            schema: SCHEMA,
            id: Uuid::new_v4(),
            subject,
            mode,
            items,
            tasks: BTreeMap::new(),
            started: now,
            limit_ms,
            ran_ms: 0,
            clock: now,
            paused: false,
            pauses: Pauses::default(),
        }
    }

    pub fn remaining_ms(&self) -> Option<u64> {
        self.limit_ms.map(|limit| limit.saturating_sub(self.ran_ms))
    }

    /// When the time runs out; absent while paused or untimed.
    pub fn deadline(&self) -> Option<u64> {
        self.remaining_ms()
            .filter(|_| !self.paused)
            .map(|left| self.clock.saturating_add(left))
    }

    fn expired(&self) -> bool {
        self.remaining_ms() == Some(0)
    }

    /// Moves the session to `now`. Once the time is out the clock stays at the deadline. A
    /// clock that went backwards adds no time and gives none back: counting goes on from the
    /// new reading with the same time left.
    fn advance(&mut self, now: u64) {
        let passed = now.saturating_sub(self.clock);
        if self.paused {
            self.pauses.total_ms = self.pauses.total_ms.saturating_add(passed);
            self.clock = now;
            return;
        }
        let ran = passed.min(self.remaining_ms().unwrap_or(u64::MAX));
        self.ran_ms = self.ran_ms.saturating_add(ran);
        self.clock = if self.expired() {
            self.clock.saturating_add(ran)
        } else {
            now
        };
    }

    fn item_of(&self, task: Uuid) -> Result<&Item> {
        self.items
            .iter()
            .find(|item| tasks(item).iter().any(|&(id, _)| id == task))
            .ok_or_else(|| TutorError::InvalidInput.into())
    }

    /// In practice an answered task is closed: its key has been shown.
    pub fn closed(&self, task: Uuid) -> bool {
        self.mode == Mode::TopicPractice
            && self.tasks.get(&task).is_some_and(|t| t.answer.is_some())
    }

    /// Adds screen time, never letting all tasks together exceed the time the test ran.
    fn add_time(&mut self, task: Uuid, elapsed_ms: u64) -> Result<()> {
        self.item_of(task)?;
        let spent = self
            .tasks
            .values()
            .fold(0u64, |sum, t| sum.saturating_add(t.elapsed_ms));
        let free = self.ran_ms.saturating_sub(spent);
        self.tasks.entry(task).or_default().elapsed_ms += elapsed_ms.min(free);
        Ok(())
    }

    fn perform(&mut self, action: Action) -> Result<()> {
        match action {
            Action::Answer { task, answer } => {
                require(!self.paused && !self.closed(task))?;
                // Refuses an answer that does not fit the task.
                score(self.item_of(task)?, task, &answer)?;
                self.tasks.entry(task).or_default().answer = (!blank(&answer)).then_some(answer);
            }
            Action::Flag { task, flagged } => {
                require(!self.paused)?;
                self.item_of(task)?;
                self.tasks.entry(task).or_default().flagged = flagged;
            }
            Action::Pause if !self.paused => {
                self.paused = true;
                self.pauses.count = self.pauses.count.saturating_add(1);
            }
            Action::Resume => self.paused = false,
            Action::Pause | Action::Get | Action::Time { .. } | Action::Submit => (),
        }
        Ok(())
    }

    /// The attempt this session would be if it ended at its clock.
    pub fn attempt(&self) -> Result<Attempt> {
        let items = self
            .items
            .iter()
            .map(|item| {
                let results = tasks(item)
                    .into_iter()
                    .map(|(task_id, _)| {
                        let state = self.tasks.get(&task_id).cloned().unwrap_or_default();
                        let answer = state.answer.unwrap_or_else(|| unanswered(&item.content));
                        Ok(TaskResult {
                            task_id,
                            points: score(item, task_id, &answer)?,
                            answer,
                            elapsed_ms: state.elapsed_ms,
                            flagged: state.flagged,
                        })
                    })
                    .collect::<Result<_>>()?;
                Ok(AttemptItem {
                    item: item.clone(),
                    results,
                })
            })
            .collect::<Result<_>>()?;
        Ok(Attempt {
            schema: self.schema,
            subject: self.subject,
            mode: self.mode,
            started: self.started,
            finished: self.clock.max(self.started),
            items,
            id: Some(self.id),
            limit_ms: self.limit_ms,
            pauses: self.pauses,
        })
    }

    /// Whether items and answers fit together, as a file read from the vault must.
    pub fn check(&self) -> Result<()> {
        self.attempt()?.totals()?;
        for (&task, state) in &self.tasks {
            self.item_of(task)?;
            require(!state.answer.as_ref().is_some_and(blank))?;
        }
        Ok(())
    }
}

/// Applies `action` at `now` to the notebook's session. A session whose time is out is
/// submitted first, whatever the call asked; screen time reported with it still counts.
pub fn act(notebook: &Path, action: Action, now: u64) -> Result<State> {
    let reading = matches!(action, Action::Get);
    let mut session = match store::read_session(notebook)? {
        Some(Ok(session)) => session,
        None if reading => return Ok(State::None),
        None => return Err(TutorError::NotFound.into()),
        Some(Err(_)) if reading => return Ok(State::Damaged),
        Some(Err(e)) => return Err(e),
    };
    // Saved already: the app stopped between saving the attempt and removing the session.
    if let Some(attempt) = store::find_attempt(notebook, session.id, session.started)? {
        store::remove_session(notebook)?;
        return Ok(State::Finished { attempt });
    }
    // Reading alone leaves the file as it is, unless the clock went backwards.
    let changes = !reading || now < session.clock;
    session.advance(now);
    if let Action::Time { task, elapsed_ms } = action {
        session.add_time(task, elapsed_ms)?;
    }
    if session.expired() || matches!(action, Action::Submit) {
        let attempt = store::save_attempt(notebook, &session.attempt()?)?;
        store::remove_session(notebook)?;
        return Ok(State::Finished { attempt });
    }
    session.perform(action)?;
    if changes {
        store::save_session(notebook, &session)?;
    }
    Ok(State::Open {
        session: Box::new(SessionView::of(&session)),
    })
}
