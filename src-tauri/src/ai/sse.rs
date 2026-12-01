use super::{Error, Result};

/// The most held for one event: the unfinished line plus the `data:` collected so far. A stream
/// that needs more is broken, and buffering it would grow without limit.
pub const MAX_EVENT_BYTES: usize = 1024 * 1024;

/// One server-sent event: the optional `event:` name and the joined `data:` lines.
#[derive(Debug, PartialEq, Eq)]
pub struct Event {
    pub name: Option<String>,
    pub data: String,
}

/// Incremental SSE parser. It splits on raw bytes, so a multi-byte character cut by a network
/// chunk is only decoded once its whole line has arrived.
#[derive(Default)]
pub struct Parser {
    line: Vec<u8>,
    name: Option<String>,
    /// The `data:` lines of the pending event, each followed by a newline.
    data: String,
}

impl Parser {
    /// The events `chunk` completes, or `BadResponse` once one passes `MAX_EVENT_BYTES`.
    pub fn push(&mut self, chunk: &[u8]) -> Result<Vec<Event>> {
        let mut events = Vec::new();
        for piece in chunk.split_inclusive(|&b| b == b'\n') {
            let bytes = piece.strip_suffix(b"\n").unwrap_or(piece);
            if self.line.len() + self.data.len() + bytes.len() > MAX_EVENT_BYTES {
                return Err(Error::BadResponse);
            }
            self.line.extend_from_slice(bytes);
            if bytes.len() < piece.len() {
                events.extend(self.end_line());
            }
        }
        Ok(events)
    }

    /// The event still pending when the stream ends: some servers leave out the final blank
    /// line, or even the last newline.
    pub fn finish(mut self) -> Option<Event> {
        self.end_line().or_else(|| self.dispatch())
    }

    /// Reads the line collected so far; a blank one ends the event.
    fn end_line(&mut self) -> Option<Event> {
        let mut line = std::mem::take(&mut self.line);
        if line.last() == Some(&b'\r') {
            line.pop();
        }
        if line.is_empty() {
            return self.dispatch();
        }
        let line = String::from_utf8_lossy(&line);
        if let Some(rest) = line.strip_prefix("data:") {
            self.data.push_str(rest.strip_prefix(' ').unwrap_or(rest));
            self.data.push('\n');
        } else if let Some(rest) = line.strip_prefix("event:") {
            self.name = Some(rest.trim().to_owned());
        }
        None
    }

    fn dispatch(&mut self) -> Option<Event> {
        let name = self.name.take();
        let mut data = std::mem::take(&mut self.data);
        // Drops the last newline; without any `data:` line there is no event.
        data.pop()?;
        Some(Event { name, data })
    }
}
