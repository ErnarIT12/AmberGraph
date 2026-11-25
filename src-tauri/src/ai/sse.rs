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
    buf: Vec<u8>,
    name: Option<String>,
    data: Vec<String>,
}

impl Parser {
    pub fn push(&mut self, chunk: &[u8]) -> Vec<Event> {
        self.buf.extend_from_slice(chunk);
        let mut events = Vec::new();
        while let Some(end) = self.buf.iter().position(|&b| b == b'\n') {
            let mut line: Vec<u8> = self.buf.drain(..=end).collect();
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            self.line(&String::from_utf8_lossy(&line), &mut events);
        }
        events
    }

    fn line(&mut self, line: &str, events: &mut Vec<Event>) {
        if line.is_empty() {
            if !self.data.is_empty() {
                events.push(Event {
                    name: self.name.take(),
                    data: self.data.join("\n"),
                });
            }
            self.name = None;
            self.data.clear();
        } else if let Some(rest) = line.strip_prefix("data:") {
            self.data
                .push(rest.strip_prefix(' ').unwrap_or(rest).to_owned());
        } else if let Some(rest) = line.strip_prefix("event:") {
            self.name = Some(rest.trim().to_owned());
        }
    }
}
