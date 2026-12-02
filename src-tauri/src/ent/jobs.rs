//! The running generation jobs, one per notebook, and how they are cancelled.
use crate::tutor::{Result, TutorError};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tokio::sync::Notify;
use uuid::Uuid;

/// A job's stop signal: a flag for the work between model calls, and a wake-up for the call
/// in progress.
#[derive(Default)]
pub struct Cancel {
    asked: AtomicBool,
    call: Notify,
}

impl Cancel {
    pub fn cancel(&self) {
        self.asked.store(true, Ordering::SeqCst);
        self.call.notify_one();
    }

    pub fn is_cancelled(&self) -> bool {
        self.asked.load(Ordering::SeqCst)
    }

    pub(super) fn call(&self) -> &Notify {
        &self.call
    }
}

struct Active {
    notebook: Uuid,
    request_id: String,
    cancel: Arc<Cancel>,
}

static ACTIVE: Mutex<Vec<Active>> = Mutex::new(Vec::new());

/// A notebook's place among the running jobs, held until dropped.
pub struct Registration {
    notebook: Uuid,
    pub cancel: Arc<Cancel>,
}

impl Drop for Registration {
    fn drop(&mut self) {
        crate::sync::lock(&ACTIVE).retain(|a| a.notebook != self.notebook);
    }
}

/// One job per notebook (`busy`).
pub fn register(notebook: Uuid, request_id: &str) -> Result<Registration> {
    if request_id.is_empty() || request_id.len() > 128 {
        return Err(TutorError::InvalidInput.into());
    }
    let mut active = crate::sync::lock(&ACTIVE);
    if active
        .iter()
        .any(|a| a.notebook == notebook || a.request_id == request_id)
    {
        return Err(TutorError::Busy.into());
    }
    let cancel = Arc::new(Cancel::default());
    active.push(Active {
        notebook,
        request_id: request_id.to_owned(),
        cancel: cancel.clone(),
    });
    Ok(Registration { notebook, cancel })
}

/// Stops the job: its current model call, its search of the sources and everything after.
/// Unknown ids are ignored.
pub fn cancel(request_id: &str) {
    for job in crate::sync::lock(&ACTIVE)
        .iter()
        .filter(|a| a.request_id == request_id)
    {
        job.cancel.cancel();
    }
}
