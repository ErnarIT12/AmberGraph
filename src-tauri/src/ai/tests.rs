use super::*;
use keys::MemoryKeys;
use serde_json::{json, Value};
use std::{net::SocketAddr, time::Duration};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::mpsc,
};

// ---- a tiny mock HTTP server -------------------------------------------------------------

#[derive(Clone)]
pub(crate) enum Reply {
    Json(u16, String),
    /// Raw SSE bytes written one chunk at a time; `hold` keeps the socket open afterwards.
    Sse {
        chunks: Vec<Vec<u8>>,
        hold: bool,
    },
    /// Chooses the reply (never another `Dynamic`) from the request, for scripted conversations.
    Dynamic(Arc<dyn Fn(&Recorded) -> Reply + Send + Sync>),
}

#[derive(Clone, Debug)]
pub(crate) struct Recorded {
    pub path: String,
    pub headers: HashMap<String, String>,
    pub body: String,
}

pub(crate) struct Mock {
    pub base: String,
    pub seen: Arc<Mutex<Vec<Recorded>>>,
}

impl Mock {
    fn port(&self) -> u16 {
        self.base.rsplit(':').next().unwrap().parse().unwrap()
    }
    fn last(&self) -> Recorded {
        self.seen
            .lock()
            .unwrap()
            .last()
            .cloned()
            .expect("a request")
    }
    fn body(&self) -> Value {
        serde_json::from_str(&self.last().body).unwrap()
    }
}

async fn read_request(socket: &mut tokio::net::TcpStream) -> Option<Recorded> {
    let mut data = Vec::new();
    let mut buf = [0u8; 4096];
    let head_end = loop {
        if let Some(at) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            break at;
        }
        let n = socket.read(&mut buf).await.ok()?;
        if n == 0 {
            return None;
        }
        data.extend_from_slice(&buf[..n]);
    };
    let head = String::from_utf8_lossy(&data[..head_end]).into_owned();
    let mut lines = head.lines();
    let target = lines.next()?.split(' ').nth(1)?.to_owned();
    let headers: HashMap<String, String> = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_owned()))
        .collect();
    let length: usize = headers
        .get("content-length")
        .map_or(0, |v| v.parse().unwrap());
    while data.len() < head_end + 4 + length {
        let n = socket.read(&mut buf).await.ok()?;
        if n == 0 {
            break;
        }
        data.extend_from_slice(&buf[..n]);
    }
    Some(Recorded {
        path: target.split('?').next()?.to_owned(),
        headers,
        body: String::from_utf8_lossy(&data[head_end + 4..]).into_owned(),
    })
}

pub(crate) async fn mock(routes: Vec<(&'static str, Reply)>) -> Mock {
    mock_on("127.0.0.1:0", routes).await.unwrap()
}

/// Like `mock`, listening on `address`; an error where it cannot be bound.
async fn mock_on(address: &str, routes: Vec<(&'static str, Reply)>) -> std::io::Result<Mock> {
    let listener = TcpListener::bind(address).await?;
    let addr: SocketAddr = listener.local_addr().unwrap();
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                return;
            };
            let (routes, log) = (routes.clone(), log.clone());
            tokio::spawn(async move {
                let Some(request) = read_request(&mut socket).await else {
                    return;
                };
                log.lock().unwrap().push(request.clone());
                let mut reply = routes
                    .iter()
                    .find(|(path, _)| *path == request.path)
                    .map(|(_, r)| r.clone())
                    .unwrap_or(Reply::Json(404, "{}".into()));
                if let Reply::Dynamic(choose) = &reply {
                    reply = choose(&request);
                }
                match reply {
                    Reply::Json(status, body) => {
                        let head = format!(
                            "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            body.len()
                        );
                        let _ = socket.write_all(head.as_bytes()).await;
                        let _ = socket.write_all(body.as_bytes()).await;
                    }
                    Reply::Dynamic(_) => unreachable!("a dynamic reply returned another one"),
                    Reply::Sse { chunks, hold } => {
                        let head = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n";
                        let _ = socket.write_all(head.as_bytes()).await;
                        for chunk in chunks {
                            let _ = socket.write_all(&chunk).await;
                            let _ = socket.flush().await;
                            tokio::time::sleep(Duration::from_millis(15)).await;
                        }
                        if hold {
                            tokio::time::sleep(Duration::from_secs(30)).await;
                        }
                    }
                }
                let _ = socket.shutdown().await;
            });
        }
    });
    Ok(Mock {
        base: format!("http://{addr}"),
        seen,
    })
}

pub(crate) fn reply(status: u16, body: Value) -> Reply {
    Reply::Json(status, body.to_string())
}

pub(crate) fn sse(text: &str) -> Reply {
    Reply::Sse {
        chunks: vec![text.as_bytes().to_vec()],
        hold: false,
    }
}

// ---- helpers -----------------------------------------------------------------------------

pub(crate) struct Fixture {
    _dir: TempDir,
    dir: PathBuf,
    keys: Arc<MemoryKeys>,
}

pub(crate) fn fixture() -> Fixture {
    let dir = TempDir::new().unwrap();
    Fixture {
        dir: dir.path().to_owned(),
        _dir: dir,
        keys: Arc::new(MemoryKeys::default()),
    }
}

impl Fixture {
    pub(crate) fn engine(&self, overrides: &[(&str, &str)]) -> Engine {
        let mut engine = Engine::new(self.dir.clone(), self.keys.clone());
        engine.cloud = http::client(false);
        engine.base_overrides = overrides
            .iter()
            .map(|(id, url)| ((*id).to_owned(), (*url).to_owned()))
            .collect();
        engine
    }
}

const KEY: &str = "sk-test-0123456789abcdef";

/// Long enough for any reply of the mock server.
const TIMEOUTS: http::Timeouts = http::Timeouts {
    headers: Duration::from_secs(5),
    idle: Duration::from_secs(5),
};

fn endpoint<'a>(client: &'a Client, base: &'a str, key: Option<&'a str>) -> Endpoint<'a> {
    Endpoint { client, base, key }
}

fn turn(role: Role, text: &str) -> Message {
    Message {
        role,
        content: text.to_owned(),
    }
}

fn user(text: &str) -> Message {
    turn(Role::User, text)
}

fn chat(model: &str) -> ResolvedChat {
    ResolvedChat {
        options: ChatOptions::default(),
        model: model.to_owned(),
        system: Some("Be brief.".to_owned()),
        messages: vec![user("Hi")],
    }
}

fn request(provider: &str, model: &str) -> ChatRequest {
    ChatRequest {
        provider: Some(provider.to_owned()),
        model: Some(model.to_owned()),
        messages: vec![user("Привет")],
        system: None,
    }
}

/// A delta handler that keeps nothing.
fn ignore(_: String) -> Result<()> {
    Ok(())
}

async fn collect(
    engine: &Arc<Engine>,
    request: impl Into<ChatWithOptions>,
) -> (String, Vec<ChatEvent>) {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let id = engine
        .chat(request, move |e| drop(tx.send(e)))
        .await
        .unwrap();
    let mut events = Vec::new();
    while let Some(event) = rx.recv().await {
        let last = !matches!(event, ChatEvent::Delta { .. });
        events.push(event);
        if last {
            break;
        }
    }
    (id, events)
}

fn text_of(events: &[ChatEvent]) -> String {
    events
        .iter()
        .filter_map(|e| match e {
            ChatEvent::Delta { text } => Some(text.as_str()),
            _ => None,
        })
        .collect()
}

pub(crate) fn openai_chunk(text: &str) -> String {
    let data = json!({"choices": [{"delta": {"content": text}}]});
    format!("data: {data}\n\n")
}

// ---- SSE parser ---------------------------------------------------------------------------

#[test]
fn sse_parser_handles_crlf_comments_names_and_multiline_data() {
    let mut parser = sse::Parser::default();
    let events = parser
        .push(b": ping\r\nevent: message_start\r\ndata: {\"a\":1}\r\n\r\ndata: x\ndata: y\n\n")
        .unwrap();
    assert_eq!(
        events,
        vec![
            sse::Event {
                name: Some("message_start".into()),
                data: "{\"a\":1}".into()
            },
            sse::Event {
                name: None,
                data: "x\ny".into()
            },
        ]
    );
}

#[test]
fn sse_parser_survives_multibyte_characters_split_byte_by_byte() {
    let text = "data: Қазақша 😀 привет\n\n";
    let mut parser = sse::Parser::default();
    let mut events = Vec::new();
    for byte in text.as_bytes() {
        events.extend(parser.push(&[*byte]).unwrap());
    }
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].data, "Қазақша 😀 привет");
}

#[test]
fn sse_parser_hands_over_the_pending_event_at_the_end_of_the_stream() {
    let run = |wire: &str| {
        let mut parser = sse::Parser::default();
        let events = parser.push(wire.as_bytes()).unwrap();
        (events.len(), parser.finish().map(|e| e.data))
    };
    assert_eq!(run("data: a\n\ndata: b"), (1, Some("b".into())));
    assert_eq!(run("data: b\ndata: c\r\n"), (0, Some("b\nc".into())));
    assert_eq!(run("data:\n"), (0, Some(String::new())));
    assert_eq!(run("data: a\n\n"), (1, None));
    assert_eq!(run("event: ping\n: comment"), (0, None));
}

#[test]
fn sse_parser_holds_at_most_the_cap_for_one_event() {
    let cap = sse::MAX_EVENT_BYTES;
    // One line without an end, arriving in pieces.
    let mut parser = sse::Parser::default();
    assert_eq!(parser.push(&vec![b'x'; cap]), Ok(vec![]));
    assert_eq!(parser.push(b"x"), Err(Error::BadResponse));
    // `data:` lines without a blank line: long ones, and empty ones (each adds a newline).
    let long = format!("data: {}\n", "x".repeat(1000));
    for wire in [long.repeat(cap / 1000 + 1), "data:\n".repeat(cap)] {
        let mut parser = sse::Parser::default();
        assert_eq!(parser.push(wire.as_bytes()), Err(Error::BadResponse));
    }
    // The cap is per event: complete events may add up to more than it in one chunk.
    let wire = format!("data: {}\n\n", "x".repeat(1000)).repeat(2000);
    assert!(wire.len() > cap);
    let mut parser = sse::Parser::default();
    assert_eq!(parser.push(wire.as_bytes()).map(|e| e.len()), Ok(2000));
}

#[test]
fn sse_cap_counts_the_event_name_and_counts_bytes_as_received() {
    let two_thirds = sse::MAX_EVENT_BYTES * 2 / 3;
    // The name and the data each fit, but not together.
    let mut parser = sse::Parser::default();
    let part = "x".repeat(two_thirds);
    let wire = format!("event: {part}\ndata: {part}\n");
    assert_eq!(parser.push(wire.as_bytes()), Err(Error::BadResponse));
    // A repeated name replaces the last one, so it is counted once.
    let mut parser = sse::Parser::default();
    let wire = "event: ping\n".repeat(sse::MAX_EVENT_BYTES);
    assert_eq!(parser.push(wire.as_bytes()), Ok(vec![]));
    // Invalid UTF-8 triples in size once decoded; the budget counts the bytes that arrived.
    let mut parser = sse::Parser::default();
    let mut wire = b"data: ".to_vec();
    wire.resize(two_thirds, 0xFF);
    wire.extend_from_slice(b"\ndata: more\n\n");
    assert_eq!(parser.push(&wire).map(|e| e.len()), Ok(1));
}

// ---- registry and keys --------------------------------------------------------------------

#[test]
fn registry_has_the_planned_providers() {
    let ids: Vec<_> = registry::PROVIDERS.iter().map(|p| p.id).collect();
    assert_eq!(
        ids,
        [
            "openai",
            "anthropic",
            "gemini",
            "xai",
            "deepseek",
            "openrouter",
            "ollama",
            "lmstudio"
        ]
    );
    assert_eq!(
        registry::find("anthropic").unwrap().protocol,
        Protocol::Anthropic
    );
    assert!(!registry::find("ollama").unwrap().key_required);
    assert!(registry::find("yandex").is_none());
}

#[test]
fn base_urls_are_validated() {
    let ollama = registry::find("ollama").unwrap();
    let ok = |u: &str| registry::validate_base_url(ollama, u);
    assert_eq!(
        ok(" http://localhost:11434/v1/ ").as_deref(),
        Some("http://localhost:11434/v1")
    );
    assert!(ok("https://127.0.0.1:8443").is_some());
    assert!(ok("http://[::1]:1234/v1").is_some());
    assert!(ok("http://localhost:1").is_some());
    assert!(ok("http://localhost:65535/v1").is_some());
    for bad in [
        "ftp://localhost",
        "localhost:11434",
        "http://example.com/v1",
        "http://localhost.evil.com",
        "http://user@localhost",
        "http://localhost:99999x",
        "http://localhost:",
        "http://localhost:0",
        "http://localhost:65536",
        "http://localhost:70000/v1",
        "http://localhost:+80",
        "http://[::1]:0",
        "http://[::1]:70000",
        "http://localhost/v1?x=1",
        "http://",
        "http://local host",
        "file:///etc/passwd",
    ] {
        assert!(ok(bad).is_none(), "{bad}");
    }
}

#[test]
fn base_urls_that_only_look_local_are_refused() {
    let ollama = registry::find("ollama").unwrap();
    for bad in [
        "http://[localhost]:11434",
        "http://[127.0.0.1]",
        "http://127.0.0.1@evil.com",
        "http://localhost.evil.com",
        "http://localhost.:11434",
        "http://0.0.0.0:11434",
        "http://2130706433",
        "http://0x7f.1",
        "http://[::ffff:127.0.0.1]",
        "http://127.1",
        "http://127.0.0.1.",
        "http://[0:0:0:0:0:0:0:1]",
        "http://LOCALHOST",
        "HTTP://localhost",
        "http://%6cocalhost",
        "http://@localhost",
        "http://localhost@localhost",
        "http://localhost\\@evil.com",
        "http:\\\\localhost",
        "http:///localhost",
        "http://localhost?",
        "http://localhost#",
        "http://local\thost",
    ] {
        assert_eq!(registry::validate_base_url(ollama, bad), None, "{bad}");
    }
}

#[test]
fn base_urls_take_any_loopback_ipv4_and_at_most_512_bytes() {
    let ollama = registry::find("ollama").unwrap();
    let ok = |u: &str| registry::validate_base_url(ollama, u);
    assert!(ok("http://127.0.0.2:11434/v1").is_some());
    assert!(ok("http://127.0.0.1:80").is_some());
    let longest = format!("http://localhost/{}", "a".repeat(495));
    assert_eq!(longest.len(), 512);
    assert!(ok(&longest).is_some());
    assert!(ok(&format!("{longest}a")).is_none());
}

#[test]
fn cloud_providers_take_no_base_url_override_at_all() {
    for p in registry::PROVIDERS.iter().filter(|p| p.kind != Kind::Local) {
        for url in [p.base_url, "https://example.com/v1", "http://localhost:1"] {
            assert_eq!(registry::validate_base_url(p, url), None, "{} {url}", p.id);
        }
    }
}

#[test]
fn every_cloud_provider_address_is_https() {
    for p in registry::PROVIDERS.iter().filter(|p| p.kind != Kind::Local) {
        assert!(p.base_url.starts_with("https://"), "{}", p.id);
    }
}

#[test]
fn a_stored_override_is_checked_again_where_it_is_used() {
    let fx = fixture();
    let engine = fx.engine(&[]);
    // Straight into memory, past the checks on setting and loading.
    engine
        .update(|s| {
            for (id, url) in [
                ("openai", "https://evil.example/v1"),
                ("anthropic", "http://localhost:8080"),
                ("ollama", "http://evil.example:11434"),
            ] {
                s.base_urls.insert(id.into(), url.into());
            }
        })
        .unwrap();
    for p in &registry::PROVIDERS {
        assert_eq!(engine.base_url(p), p.base_url, "{}", p.id);
    }
}

#[tokio::test]
async fn the_cloud_client_refuses_plain_http() {
    let server = mock(vec![("/models", reply(200, json!({})))]).await;
    let fx = fixture();
    let engine = Engine::new(fx.dir.clone(), fx.keys.clone());
    let sent = engine
        .cloud
        .get(format!("{}/models", server.base))
        .send()
        .await;
    assert!(sent.is_err_and(|e| e.is_builder()));
    assert!(server.seen.lock().unwrap().is_empty());
}

async fn answers_on_localhost(client: &Client, port: u16) -> bool {
    let url = format!("http://localhost:{port}/models");
    let sent = client.get(url).send().await;
    sent.is_ok_and(|r| r.status().is_success())
}

#[tokio::test]
async fn the_local_client_sends_localhost_to_this_computer() {
    let fx = fixture();
    let engine = Engine::new(fx.dir.clone(), fx.keys.clone());
    let routes = vec![("/models", reply(200, json!({})))];
    // The pinned addresses have port 0, so the URL's port is the one used.
    let v4 = mock(routes.clone()).await;
    assert!(answers_on_localhost(&engine.local, v4.port()).await);
    // IPv4 comes first, even where the system resolver would put `::1` first.
    if let Ok(v6) = mock_on(&format!("[::1]:{}", v4.port()), routes.clone()).await {
        assert!(answers_on_localhost(&engine.local, v4.port()).await);
        assert!(v6.seen.lock().unwrap().is_empty());
    }
    // A server on `::1` alone is reached too (skipped where there is no IPv6).
    if let Ok(v6) = mock_on("[::1]:0", routes).await {
        assert!(answers_on_localhost(&engine.local, v6.port()).await);
        assert_eq!(v6.seen.lock().unwrap().len(), 1);
    }
}

#[tokio::test]
async fn loading_drops_base_urls_that_could_not_have_been_set() {
    let fx = fixture();
    let stored = json!({"base_urls": {
        "openai": "https://evil.example/v1",
        "anthropic": "http://localhost:8080",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
        "ollama": " http://127.0.0.1:11435/v1/ ",
        "lmstudio": "ftp://localhost:1234",
        "nobody": "http://localhost:1"
    }});
    std::fs::write(fx.dir.join(settings::FILE), stored.to_string()).unwrap();
    let engine = fx.engine(&[]);
    for p in &registry::PROVIDERS {
        let expected = match p.id {
            "ollama" => "http://127.0.0.1:11435/v1",
            _ => p.base_url,
        };
        assert_eq!(engine.base_url(p), expected, "{}", p.id);
    }
    // The next save leaves the dropped entries out of the file.
    engine.set_key("openai", KEY).await.unwrap();
    let saved = std::fs::read_to_string(fx.dir.join(settings::FILE)).unwrap();
    let saved: Value = serde_json::from_str(&saved).unwrap();
    assert_eq!(
        saved["base_urls"],
        json!({"ollama": "http://127.0.0.1:11435/v1"})
    );
}

#[test]
fn loading_drops_local_base_urls_with_a_bad_scheme_port_or_host() {
    for bad in [
        "ftp://localhost",
        "http://localhost:0",
        "http://localhost:70000",
        "http://192.168.1.20:11434/v1",
        "https://example.com/v1",
    ] {
        let fx = fixture();
        let stored = json!({"base_urls": {"ollama": bad}});
        std::fs::write(fx.dir.join(settings::FILE), stored.to_string()).unwrap();
        assert!(fx.engine(&[]).read(|s| s.base_urls.is_empty()), "{bad}");
    }
}

#[test]
fn key_shape_is_checked_and_trimmed() {
    assert_eq!(keys::clean_key("  sk-abcdefgh \n").unwrap(), "sk-abcdefgh");
    for bad in [
        "",
        "short",
        "has space inside1",
        "кириллица-ключ",
        &"a".repeat(513),
    ] {
        assert_eq!(keys::clean_key(bad), Err(Error::InvalidKeyFormat), "{bad}");
    }
}

#[test]
fn memory_keystore_round_trips_and_deletes_idempotently() {
    let store = MemoryKeys::default();
    assert_eq!(store.get("openai"), Ok(None));
    store.set("openai", KEY).unwrap();
    assert_eq!(store.get("openai").unwrap().as_deref(), Some(KEY));
    store.delete("openai").unwrap();
    store.delete("openai").unwrap();
    assert_eq!(store.get("openai"), Ok(None));
}

#[tokio::test]
async fn unavailable_keychain_is_a_typed_error_without_file_fallback() {
    let fx = fixture();
    let engine = Engine::new(fx.dir.clone(), Arc::new(MemoryKeys::unavailable()));
    assert_eq!(
        engine.set_key("openai", KEY).await,
        Err(Error::KeychainUnavailable)
    );
    assert_eq!(
        engine.models("openai").await.map(drop),
        Err(Error::KeychainUnavailable)
    );
    assert!(!fx.dir.join(settings::FILE).exists());
    let listed = engine.providers().await;
    assert_eq!(listed.keychain, KeychainStatus::Unavailable);
    assert!(listed.providers.iter().all(|p| !p.has_key));
    assert_eq!(
        serde_json::to_value(&listed).unwrap()["keychain"],
        "unavailable"
    );
}

#[test]
fn openai_reasoning_models_get_no_temperature_but_the_token_cap() {
    let openai = registry::find("openai").unwrap();
    for (model, sent) in [
        ("o1", false),
        ("o3", false),
        ("o3-mini", false),
        ("o4-mini", false),
        ("gpt-5", false),
        ("gpt-5.1-mini", false),
        ("gpt-5-chat-latest", true),
        ("gpt-4o", true),
    ] {
        let mut request = chat(model);
        request.options.temperature = Some(0.3);
        request.options.max_tokens = Some(50);
        let body = openai::body(openai, &request);
        assert_eq!(body.get("temperature").is_some(), sent, "{model}");
        assert_eq!(body["max_completion_tokens"], 50, "{model}");
        assert!(body.get("max_tokens").is_none(), "{model}");
    }
    // Only OpenAI itself: a local `o3` model keeps the temperature.
    let mut request = chat("o3");
    request.options.temperature = Some(0.3);
    let ollama = registry::find("ollama").unwrap();
    assert_eq!(openai::body(ollama, &request)["temperature"], 0.3);
}

#[test]
fn anthropic_sends_a_schema_natively_and_never_a_temperature() {
    let schema = json!({"type": "object", "properties": {}, "additionalProperties": false});
    let mut request = chat("claude-haiku-5-5");
    request.options.temperature = Some(0.3);
    request.options.response_format = Some(ResponseFormat::JsonSchema {
        schema: schema.clone(),
    });
    let body = anthropic::body(&request);
    assert_eq!(
        body["output_config"],
        json!({"format": {"type": "json_schema", "schema": schema}})
    );
    assert!(body.get("temperature").is_none());
    assert!(body.get("response_format").is_none());
    request.options.response_format = Some(ResponseFormat::JsonObject);
    assert!(anthropic::body(&request).get("output_config").is_none());
}

#[test]
fn error_codes_serialise_as_snake_case_strings() {
    assert_eq!(
        serde_json::to_string(&Error::KeychainUnavailable).unwrap(),
        "\"keychain_unavailable\""
    );
    assert_eq!(
        serde_json::to_string(&Error::ModelNotFound).unwrap(),
        "\"model_not_found\""
    );
}

#[test]
fn chat_events_have_the_documented_shape() {
    let delta = serde_json::to_value(ChatEvent::Delta { text: "Hi".into() }).unwrap();
    assert_eq!(delta, json!({"type": "delta", "text": "Hi"}));
    let done = serde_json::to_value(ChatEvent::Done {
        usage: Some(Usage {
            input_tokens: Some(3),
            output_tokens: None,
        }),
        stop_reason: StopReason::Refused,
    })
    .unwrap();
    assert_eq!(
        done,
        json!({"type": "done", "usage": {"input_tokens": 3, "output_tokens": null}, "stop_reason": "refused"})
    );
    let error = serde_json::to_value(ChatEvent::Error {
        error: Error::Offline,
    })
    .unwrap();
    assert_eq!(error, json!({"type": "error", "error": "offline"}));
}

// ---- OpenAI-compatible adapter ------------------------------------------------------------

#[tokio::test]
async fn openai_lists_only_chat_models_sorted_and_sends_bearer() {
    let server = mock(vec![(
        "/models",
        reply(200, json!({"data": [
            {"id": "text-embedding-3-small"}, {"id": "whisper-1"}, {"id": "gpt-4o"},
            {"id": "o3-mini"}, {"id": "dall-e-3"}, {"id": "chatgpt-4o-latest"}, {"id": "babbage-002"}
        ]})),
    )])
    .await;
    let client = http::client(false);
    let openai = registry::find("openai").unwrap();
    let models = openai::list_models(&endpoint(&client, &server.base, Some(KEY)), openai)
        .await
        .unwrap();
    let ids: Vec<_> = models.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, ["chatgpt-4o-latest", "gpt-4o", "o3-mini"]);
    assert_eq!(
        server.last().headers["authorization"],
        format!("Bearer {KEY}")
    );
}

#[tokio::test]
async fn gemini_model_ids_lose_the_models_prefix_and_local_sends_no_auth() {
    let server = mock(vec![(
        "/models",
        reply(
            200,
            json!({"data": [{"id": "models/gemini-2.5-pro"}, {"id": "models/text-embedding-004"}]}),
        ),
    )])
    .await;
    let client = http::client(false);
    let gemini = registry::find("gemini").unwrap();
    let models = openai::list_models(&endpoint(&client, &server.base, None), gemini)
        .await
        .unwrap();
    assert_eq!(models.len(), 1);
    assert_eq!(models[0].id, "gemini-2.5-pro");
    assert!(!server.last().headers.contains_key("authorization"));
}

#[tokio::test]
async fn http_errors_map_to_typed_errors() {
    let cases = [
        (401, Error::InvalidKey),
        (403, Error::InvalidKey),
        (404, Error::ModelNotFound),
        (429, Error::RateLimited),
        (500, Error::ProviderUnavailable),
        (503, Error::ProviderUnavailable),
        (529, Error::ProviderUnavailable),
        (400, Error::BadRequest),
        (402, Error::Billing),
    ];
    let client = http::client(false);
    let openai = registry::find("openai").unwrap();
    for (status, expected) in cases {
        let server = mock(vec![(
            "/models",
            reply(status, json!({"error": {"message": KEY}})),
        )])
        .await;
        let result = openai::list_models(&endpoint(&client, &server.base, Some(KEY)), openai).await;
        assert_eq!(result.map(drop), Err(expected), "status {status}");
    }
}

#[tokio::test]
async fn unreachable_server_is_offline_and_bad_json_is_bad_response() {
    let client = http::client(false);
    let openai = registry::find("openai").unwrap();
    let closed = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", closed.local_addr().unwrap());
    drop(closed);
    let result = openai::list_models(&endpoint(&client, &base, None), openai).await;
    assert_eq!(result.map(drop), Err(Error::Offline));
    let server = mock(vec![("/models", Reply::Json(200, "not json".into()))]).await;
    let result = openai::list_models(&endpoint(&client, &server.base, None), openai).await;
    assert_eq!(result.map(drop), Err(Error::BadResponse));
}

#[tokio::test]
async fn openai_stream_assembles_cyrillic_split_across_chunks() {
    let mut wire = String::new();
    for part in ["При", "вет, ", "мир! Қаз", "ақша 😀"] {
        wire += &openai_chunk(part);
    }
    wire += &format!(
        "data: {}\n\n",
        json!({"choices": [{"delta": {}, "finish_reason": "stop"}]})
    );
    wire += &format!(
        "data: {}\n\n",
        json!({"choices": [], "usage": {"prompt_tokens": 7, "completion_tokens": 9}})
    );
    wire += "data: [DONE]\n\n";
    // Cut the wire in 5-byte pieces: this splits multi-byte letters and even the SSE framing.
    let chunks = wire.as_bytes().chunks(5).map(<[u8]>::to_vec).collect();
    let server = mock(vec![(
        "/chat/completions",
        Reply::Sse {
            chunks,
            hold: false,
        },
    )])
    .await;
    let client = http::client(false);
    let openai = registry::find("openai").unwrap();
    let mut out = String::new();
    let finish = openai::stream_chat(
        &endpoint(&client, &server.base, Some(KEY)),
        openai,
        &chat("gpt-4o"),
        TIMEOUTS,
        |t| {
            out += &t;
            Ok(())
        },
    )
    .await
    .unwrap();
    assert_eq!(out, "Привет, мир! Қазақша 😀");
    assert_eq!(finish.stop_reason, StopReason::EndTurn);
    assert_eq!(
        finish.usage,
        Some(Usage {
            input_tokens: Some(7),
            output_tokens: Some(9)
        })
    );
    let body = server.body();
    assert_eq!(body["stream"], true);
    assert_eq!(body["stream_options"]["include_usage"], true);
    assert_eq!(
        body["messages"][0],
        json!({"role": "system", "content": "Be brief."})
    );
    assert_eq!(
        body["messages"][1],
        json!({"role": "user", "content": "Hi"})
    );
    assert_eq!(
        server.last().headers["authorization"],
        format!("Bearer {KEY}")
    );
}

#[tokio::test]
async fn openai_stream_errors_and_truncation() {
    let client = http::client(false);
    let gemini = registry::find("gemini").unwrap();
    let run = |server: &Mock| {
        let (client, base) = (client.clone(), server.base.clone());
        async move {
            openai::stream_chat(
                &endpoint(&client, &base, None),
                gemini,
                &chat("m"),
                TIMEOUTS,
                ignore,
            )
            .await
        }
    };
    let cut = mock(vec![("/chat/completions", sse(&openai_chunk("half")))]).await;
    assert_eq!(run(&cut).await.map(drop), Err(Error::BadResponse));
    let limited = mock(vec![(
        "/chat/completions",
        sse("data: {\"error\":{\"code\":429}}\n\n"),
    )])
    .await;
    assert_eq!(run(&limited).await.map(drop), Err(Error::RateLimited));
    let refused = mock(vec![("/chat/completions", sse("data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"content_filter\"}]}\n\ndata: [DONE]\n\n"))]).await;
    assert_eq!(
        run(&refused).await.unwrap().stop_reason,
        StopReason::Refused
    );
    let rate = mock(vec![("/chat/completions", reply(429, json!({})))]).await;
    assert_eq!(run(&rate).await.map(drop), Err(Error::RateLimited));
    // Gemini does not get stream_options.
    assert!(rate.body().get("stream_options").is_none());
}

#[tokio::test]
async fn stalled_stream_times_out() {
    let server = mock(vec![(
        "/chat/completions",
        Reply::Sse {
            chunks: vec![openai_chunk("a").into_bytes()],
            hold: true,
        },
    )])
    .await;
    let client = http::client(false);
    let ollama = registry::find("ollama").unwrap();
    let mut out = String::new();
    let result = openai::stream_chat(
        &endpoint(&client, &server.base, None),
        ollama,
        &chat("llama"),
        http::Timeouts {
            idle: Duration::from_millis(200),
            ..TIMEOUTS
        },
        |t| {
            out += &t;
            Ok(())
        },
    )
    .await;
    assert_eq!(result.map(drop), Err(Error::Timeout));
    assert_eq!(out, "a");
}

/// Accepts connections and never answers.
async fn silent_server() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        let mut open = Vec::new();
        while let Ok((socket, _)) = listener.accept().await {
            open.push(socket);
        }
    });
    base
}

const QUICK_HEADERS: http::Timeouts = http::Timeouts {
    headers: Duration::from_millis(100),
    ..TIMEOUTS
};

#[tokio::test]
async fn a_server_that_never_sends_headers_times_out() {
    let base = silent_server().await;
    let client = http::client(false);
    let ep = endpoint(&client, &base, None);
    let ollama = registry::find("ollama").unwrap();
    let result = openai::stream_chat(&ep, ollama, &chat("m"), QUICK_HEADERS, ignore).await;
    assert_eq!(result.map(drop), Err(Error::Timeout));
    let result = anthropic::stream_chat(&ep, &chat("m"), QUICK_HEADERS, ignore).await;
    assert_eq!(result.map(drop), Err(Error::Timeout));
}

#[tokio::test]
async fn chat_reports_a_header_timeout_and_frees_the_request() {
    let base = silent_server().await;
    let fx = fixture();
    let mut engine = fx.engine(&[("ollama", &base)]);
    engine.timeouts = QUICK_HEADERS;
    let engine = Arc::new(engine);
    let (_, events) = collect(&engine, request("ollama", "m")).await;
    assert_eq!(
        events,
        [ChatEvent::Error {
            error: Error::Timeout
        }]
    );
    assert!(engine.inflight.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_last_event_without_its_blank_line_still_counts() {
    let client = http::client(false);
    let ollama = registry::find("ollama").unwrap();
    let last = r#"data: {"choices":[{"delta":{"content":"hi"},"finish_reason":"stop"}]}"#;
    for (wire, expected) in [
        (last.to_owned(), Ok("hi")),
        (format!("{last}\n"), Ok("hi")),
        // A tail cut off after the finish reason does not spoil the answer.
        (format!("{last}\n\ndata: {{\"usa"), Ok("hi")),
        (
            openai_chunk("half") + "data: {\"cho",
            Err(Error::BadResponse),
        ),
        (
            "data: {\"error\":{\"code\":429}}".to_owned(),
            Err(Error::RateLimited),
        ),
    ] {
        let server = mock(vec![("/chat/completions", sse(&wire))]).await;
        let mut out = String::new();
        let result = openai::stream_chat(
            &endpoint(&client, &server.base, None),
            ollama,
            &chat("m"),
            TIMEOUTS,
            |t| {
                out += &t;
                Ok(())
            },
        )
        .await;
        assert_eq!(result.map(|_| out.as_str()), expected, "{wire}");
    }
    let wire = anthropic_wire(&["ok"], "end_turn");
    let server = mock(vec![("/v1/messages", sse(wire.trim_end()))]).await;
    let ep = endpoint(&client, &server.base, Some(KEY));
    let finish = anthropic::stream_chat(&ep, &chat("claude-haiku-5-5"), TIMEOUTS, ignore).await;
    assert_eq!(finish.unwrap().stop_reason, StopReason::EndTurn);
}

// ---- Anthropic adapter --------------------------------------------------------------------

pub(crate) fn anthropic_wire(text_parts: &[&str], stop: &str) -> String {
    let mut wire = format!(
        "event: message_start\ndata: {}\n\n: ping\n\n",
        json!({"type": "message_start", "message": {"usage": {"input_tokens": 11, "output_tokens": 1}}})
    );
    wire += &format!(
        "event: content_block_start\ndata: {}\n\n",
        json!({"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}})
    );
    for part in text_parts {
        wire += &format!(
            "event: content_block_delta\ndata: {}\n\n",
            json!({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": part}})
        );
    }
    wire += &format!(
        "event: content_block_stop\ndata: {}\n\n",
        json!({"type": "content_block_stop", "index": 0})
    );
    wire += &format!(
        "event: message_delta\ndata: {}\n\n",
        json!({"type": "message_delta", "delta": {"stop_reason": stop}, "usage": {"output_tokens": 42}})
    );
    wire + "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"
}

#[tokio::test]
async fn anthropic_models_pin_recommended_first_and_send_required_headers() {
    let server = mock(vec![(
        "/v1/models",
        reply(
            200,
            json!({"data": [
            {"id": "claude-old-1", "display_name": "Old"},
            {"id": "claude-haiku-5-5", "display_name": "Claude Haiku 5.5"},
            {"id": "claude-opus-5-5", "display_name": "Claude Opus 5.5"},
            {"id": "claude-sonnet-5-5", "display_name": "Claude Sonnet 5.5"}
        ], "has_more": false}),
        ),
    )])
    .await;
    let client = http::client(false);
    let models = anthropic::list_models(&endpoint(&client, &server.base, Some(KEY)))
        .await
        .unwrap();
    let ids: Vec<_> = models
        .iter()
        .map(|m| (m.id.as_str(), m.recommended))
        .collect();
    assert_eq!(
        ids,
        [
            ("claude-opus-5-5", true),
            ("claude-sonnet-5-5", true),
            ("claude-haiku-5-5", true),
            ("claude-old-1", false)
        ]
    );
    assert_eq!(models[0].name, "Claude Opus 5.5");
    let seen = server.last();
    assert_eq!(seen.headers["x-api-key"], KEY);
    assert_eq!(seen.headers["anthropic-version"], "2026-10-21");
    assert!(!seen.headers.contains_key("authorization"));
}

#[tokio::test]
async fn anthropic_stream_assembles_text_usage_and_stop_reason() {
    let wire = anthropic_wire(&["Сәл", "ем, ", "мир"], "end_turn");
    let chunks = wire.as_bytes().chunks(7).map(<[u8]>::to_vec).collect();
    let server = mock(vec![(
        "/v1/messages",
        Reply::Sse {
            chunks,
            hold: false,
        },
    )])
    .await;
    let client = http::client(false);
    let mut out = String::new();
    let finish = anthropic::stream_chat(
        &endpoint(&client, &server.base, Some(KEY)),
        &chat("claude-haiku-5-5"),
        TIMEOUTS,
        |t| {
            out += &t;
            Ok(())
        },
    )
    .await
    .unwrap();
    assert_eq!(out, "Сәлем, мир");
    assert_eq!(finish.stop_reason, StopReason::EndTurn);
    assert_eq!(
        finish.usage,
        Some(Usage {
            input_tokens: Some(11),
            output_tokens: Some(42)
        })
    );
    let body = server.body();
    assert_eq!(body["max_tokens"], 16000);
    assert_eq!(body["stream"], true);
    assert_eq!(body["system"], "Be brief.");
    assert_eq!(body["messages"], json!([{"role": "user", "content": "Hi"}]));
    for banned in ["temperature", "top_p", "top_k", "fallbacks"] {
        assert!(body.get(banned).is_none(), "{banned}");
    }
    assert!(!server.last().headers.contains_key("anthropic-beta"));
    assert_eq!(server.last().headers["x-api-key"], KEY);
}

#[tokio::test]
async fn anthropic_fallbacks_are_requested_for_opus_sonnet_and_fable_only() {
    let client = http::client(false);
    for (model, wants) in [
        ("claude-opus-5-5", true),
        ("claude-sonnet-5-5", true),
        ("claude-fable-5-2", true),
        ("claude-haiku-5-5", false),
    ] {
        let server = mock(vec![(
            "/v1/messages",
            sse(&anthropic_wire(&["ok"], "end_turn")),
        )])
        .await;
        anthropic::stream_chat(
            &endpoint(&client, &server.base, Some(KEY)),
            &chat(model),
            TIMEOUTS,
            ignore,
        )
        .await
        .unwrap();
        let (seen, body) = (server.last(), server.body());
        assert_eq!(body["model"], model);
        assert_eq!(
            body.get("fallbacks"),
            wants.then_some(&json!("default")),
            "{model}"
        );
        assert_eq!(
            seen.headers.get("anthropic-beta").map(String::as_str),
            wants.then_some("server-side-fallback-2026-07-01"),
            "{model}"
        );
        assert!(body.get("temperature").is_none());
    }
}

#[tokio::test]
async fn anthropic_refusal_is_a_typed_outcome_and_errors_map() {
    let client = http::client(false);
    let refused = mock(vec![("/v1/messages", sse(&anthropic_wire(&[], "refusal")))]).await;
    let finish = anthropic::stream_chat(
        &endpoint(&client, &refused.base, Some(KEY)),
        &chat("claude-opus-5-5"),
        TIMEOUTS,
        ignore,
    )
    .await
    .unwrap();
    assert_eq!(finish.stop_reason, StopReason::Refused);

    let overloaded = "event: error\ndata: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"x\"}}\n\n";
    let server = mock(vec![("/v1/messages", sse(overloaded))]).await;
    let result = anthropic::stream_chat(
        &endpoint(&client, &server.base, Some(KEY)),
        &chat("claude-opus-5-5"),
        TIMEOUTS,
        ignore,
    )
    .await;
    assert_eq!(result.map(drop), Err(Error::ProviderUnavailable));

    let unauthorised = mock(vec![(
        "/v1/messages",
        reply(
            401,
            json!({"type": "error", "error": {"type": "authentication_error", "message": "bad"}}),
        ),
    )])
    .await;
    let result = anthropic::stream_chat(
        &endpoint(&client, &unauthorised.base, Some(KEY)),
        &chat("claude-opus-5-5"),
        TIMEOUTS,
        ignore,
    )
    .await;
    assert_eq!(result.map(drop), Err(Error::InvalidKey));

    let cut = mock(vec![(
        "/v1/messages",
        sse("event: message_start\ndata: {\"type\":\"message_start\",\"message\":{}}\n\n"),
    )])
    .await;
    let result = anthropic::stream_chat(
        &endpoint(&client, &cut.base, Some(KEY)),
        &chat("claude-opus-5-5"),
        TIMEOUTS,
        ignore,
    )
    .await;
    assert_eq!(result.map(drop), Err(Error::BadResponse));
}

// ---- size limits ----------------------------------------------------------------------------

#[tokio::test]
async fn a_model_list_over_the_limit_is_refused_by_both_adapters() {
    let client = http::client(false);
    let openai = registry::find("openai").unwrap();
    for (padding, expected) in [
        (http::MAX_LIST_BYTES - 100, Ok(1)),
        (http::MAX_LIST_BYTES, Err(Error::BadResponse)),
    ] {
        let list = json!({"data": [{"id": "gpt-x", "name": "x".repeat(padding)}]});
        let server = mock(vec![
            ("/models", reply(200, list.clone())),
            ("/v1/models", reply(200, list)),
        ])
        .await;
        let ep = endpoint(&client, &server.base, None);
        let listed = openai::list_models(&ep, openai).await;
        assert_eq!(listed.map(|m| m.len()), expected, "{padding}");
        let listed = anthropic::list_models(&ep).await;
        assert_eq!(listed.map(|m| m.len()), expected, "{padding}");
    }
}

#[tokio::test]
async fn complete_collects_at_most_the_answer_limit() {
    let full = openai_chunk(&"a".repeat(1024)).repeat(MAX_ANSWER_BYTES / 1024);
    let one_more = openai_chunk("b");
    let stop = "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n";
    for (wire, expected) in [
        (format!("{full}data: [DONE]\n\n"), Ok(MAX_ANSWER_BYTES)),
        (
            format!("{full}{one_more}data: [DONE]\n\n"),
            Err(Error::BadResponse),
        ),
        // Over the limit in a last event without its blank line, after the finish reason.
        (
            format!("{full}{stop}{}", one_more.trim_end()),
            Err(Error::BadResponse),
        ),
    ] {
        let server = mock(vec![("/chat/completions", sse(&wire))]).await;
        let fx = fixture();
        let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
        let mut shown = 0;
        let result = engine
            .complete_streaming(request("ollama", "m"), "r1", |d: &str| shown += d.len())
            .await;
        assert_eq!(result.map(|done| done.text.len()), expected);
        assert_eq!(shown, MAX_ANSWER_BYTES);
    }
}

// ---- turn order ---------------------------------------------------------------------------

#[test]
fn normalising_joins_neighbours_and_drops_leading_assistant_turns() {
    use Role::{Assistant, User};
    let turns = normalise(vec![
        turn(Assistant, "greeting"),
        turn(Assistant, "more"),
        turn(User, "context"),
        turn(User, "first"),
        turn(Assistant, "a"),
        turn(Assistant, "b"),
        turn(User, "last"),
    ])
    .unwrap();
    let turns: Vec<_> = turns.iter().map(|m| (m.role, m.content.as_str())).collect();
    assert_eq!(
        turns,
        [
            (User, "context\n\nfirst"),
            (Assistant, "a\n\nb"),
            (User, "last")
        ]
    );
}

#[test]
fn normalised_turns_alternate_from_the_user_and_are_never_empty() {
    let text = |turns: &[Message]| {
        turns
            .iter()
            .map(|m| m.content.as_str())
            .collect::<Vec<_>>()
            .join("\n\n")
    };
    // Every order of up to six turns that ends on the user, as `resolve` requires.
    for len in 1..=6 {
        for pattern in 0..1u32 << (len - 1) {
            let mut input: Vec<Message> = (0..len - 1)
                .map(|i| {
                    let assistant = (pattern >> i) & 1 == 1;
                    let role = if assistant {
                        Role::Assistant
                    } else {
                        Role::User
                    };
                    turn(role, &i.to_string())
                })
                .collect();
            input.push(user("last"));
            let out = normalise(input.clone()).unwrap();
            assert_eq!(out.first().map(|m| m.role), Some(Role::User), "{input:?}");
            assert!(out.windows(2).all(|w| w[0].role != w[1].role), "{input:?}");
            // Only the leading assistant turns are lost, and the order is kept.
            let first_user = input.iter().position(|m| m.role == Role::User).unwrap();
            assert_eq!(text(&out), text(&input[first_user..]), "{input:?}");
        }
    }
}

#[test]
fn normalising_drops_blank_turns_before_joining_and_refuses_nothing_left() {
    use Role::{Assistant, User};
    let turns = normalise(vec![
        turn(User, "  "),
        turn(Assistant, "greeting"),
        turn(User, "q"),
        turn(Assistant, "\n\t"),
        turn(User, "more"),
        turn(Assistant, ""),
        turn(User, "last"),
    ])
    .unwrap();
    let turns: Vec<_> = turns.iter().map(|m| (m.role, m.content.as_str())).collect();
    assert_eq!(turns, [(User, "q\n\nmore\n\nlast")]);
    for nothing in [
        vec![],
        vec![turn(User, " \n")],
        vec![
            turn(User, ""),
            turn(Assistant, "greeting"),
            turn(User, "\u{3000}"),
        ],
    ] {
        let result = normalise(nothing).map(|turns| turns.len());
        assert_eq!(result, Err(Error::InvalidInput));
    }
}

#[tokio::test]
async fn a_conversation_that_ends_on_the_assistant_once_blank_turns_go_is_invalid() {
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[]));
    for messages in [
        vec![user(" ")],
        vec![user("q"), turn(Role::Assistant, "a"), user("\n")],
    ] {
        let chat_request = ChatRequest {
            messages,
            ..request("ollama", "m")
        };
        let result = engine.complete(chat_request, "r1").await;
        assert_eq!(result.map(drop), Err(Error::InvalidInput));
    }
}

#[tokio::test]
async fn chat_options_reach_only_the_supported_wire_fields() {
    let server = mock(vec![
        ("/chat/completions", sse("data: [DONE]\n\n")),
        ("/v1/messages", sse(&anthropic_wire(&["ok"], "end_turn"))),
    ])
    .await;
    let fx = fixture();
    let schema = json!({"type": "object", "properties": {}, "additionalProperties": false});
    let object_format = json!({"type": "json_object"});
    for provider in &registry::PROVIDERS {
        let id = provider.id;
        let engine = Arc::new(fx.engine(&[(id, &server.base)]));
        if provider.key_required {
            engine.set_key(id, KEY).await.unwrap();
        }
        // Deserialize the same flat payload as chat_stream, including a legacy request.
        let mut payload = json!({"provider": id, "model": "m", "messages": [{"role":"user","content":"Reply in JSON"}]});
        let bare: ChatWithOptions = serde_json::from_value(payload.clone()).unwrap();
        engine.complete(bare, "bare").await.unwrap();
        let body = server.body();
        assert!(body.get("response_format").is_none(), "{id}");
        assert!(body.get("temperature").is_none(), "{id}");
        assert!(body.get("max_completion_tokens").is_none(), "{id}");
        assert_eq!(
            body.get("max_tokens"),
            (id == "anthropic").then_some(&json!(16_000)),
            "{id}"
        );

        payload["max_tokens"] = json!(123);
        payload["temperature"] = json!(0.25);
        for format in [
            &object_format,
            &json!({"type": "json_schema", "schema": schema}),
        ] {
            payload["response_format"] = format.clone();
            let configured: ChatWithOptions = serde_json::from_value(payload.clone()).unwrap();
            let (_, events) = collect(&engine, configured).await;
            assert!(matches!(events.last(), Some(ChatEvent::Done { .. })));
            let body = server.body();
            let expected_format = match (id, format == &object_format) {
                ("anthropic", _) => None,
                ("deepseek", _) => Some(object_format.clone()),
                ("lmstudio", true) => Some(json!({"type": "json_schema", "json_schema": {
                    "name": "response", "schema": {"type": "object", "additionalProperties": true}
                }})),
                (_, true) => Some(object_format.clone()),
                (_, false) => Some(json!({"type": "json_schema", "json_schema": {
                    "name": "response", "strict": true, "schema": schema
                }})),
            };
            assert_eq!(
                body.get("response_format"),
                expected_format.as_ref(),
                "{id}"
            );
            if id == "anthropic" {
                assert!(body.get("temperature").is_none());
                let native = (format != &object_format)
                    .then(|| json!({"format": {"type": "json_schema", "schema": schema}}));
                assert_eq!(body.get("output_config"), native.as_ref());
            } else {
                assert_eq!(body["temperature"], 0.25, "{id}");
            }
            let (limit, other) = if matches!(id, "openai" | "xai") {
                ("max_completion_tokens", "max_tokens")
            } else {
                ("max_tokens", "max_completion_tokens")
            };
            assert_eq!(body[limit], 123, "{id}");
            assert!(body.get(other).is_none(), "{id}");
        }
    }
}

#[test]
fn invalid_chat_options_are_rejected_before_dispatch() {
    let fx = fixture();
    let engine = fx.engine(&[]);
    for options in [
        json!({"temperature": -0.1}),
        json!({"temperature": 2.1}),
        json!({"max_tokens": 0}),
        json!({"response_format": {"type": "json_schema", "schema": []}}),
        json!({"response_format": {"type": "json_schema", "schema": {"description": "x".repeat(MAX_TEXT_BYTES)}}}),
    ] {
        let configured = ChatWithOptions {
            chat: request("ollama", "m"),
            options: serde_json::from_value(options).unwrap(),
        };
        assert_eq!(engine.resolve(configured).err(), Some(Error::InvalidInput));
    }
}

#[tokio::test]
async fn both_adapters_get_alternating_turns_and_the_system_prompt_apart() {
    let server = mock(vec![
        ("/chat/completions", sse("data: [DONE]\n\n")),
        ("/v1/messages", sse(&anthropic_wire(&["ok"], "end_turn"))),
    ])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base), ("anthropic", &server.base)]));
    engine.set_key("anthropic", KEY).await.unwrap();
    let expected = json!([
        {"role": "user", "content": "context\n\nfirst question"},
        {"role": "assistant", "content": "answer"},
        {"role": "user", "content": "question\n\nreply in JSON"}
    ]);
    for provider in ["ollama", "anthropic"] {
        // The tutor's context before a history that starts with the student, then a retry
        // after an empty answer.
        let messages = vec![
            user("context"),
            user("first question"),
            turn(Role::Assistant, "answer"),
            user("question"),
            user("reply in JSON"),
        ];
        let chat_request = ChatRequest {
            messages,
            system: Some("Be brief.".into()),
            ..request(provider, "m")
        };
        engine.complete(chat_request, "r1").await.unwrap();
        let body = server.body();
        let mut sent = body["messages"].as_array().unwrap().clone();
        if provider == "ollama" {
            let system = sent.remove(0);
            assert_eq!(system, json!({"role": "system", "content": "Be brief."}));
        } else {
            assert_eq!(body["system"], "Be brief.");
        }
        assert_eq!(Value::Array(sent), expected, "{provider}");
    }
}

// ---- engine: commands, settings, cancel ---------------------------------------------------

#[tokio::test]
async fn key_flow_never_exposes_the_key() {
    let server = mock(vec![(
        "/v1/models",
        reply(200, json!({"data": [{"id": "claude-opus-5-5"}]})),
    )])
    .await;
    let fx = fixture();
    let engine = fx.engine(&[("anthropic", &server.base)]);
    assert_eq!(
        engine.set_key("anthropic", "short").await,
        Err(Error::InvalidKeyFormat)
    );
    assert_eq!(
        engine.set_key("ollama", KEY).await,
        Err(Error::InvalidInput)
    );
    assert_eq!(
        engine.set_key("nope", KEY).await,
        Err(Error::UnknownProvider)
    );
    assert_eq!(
        engine.models("anthropic").await.map(drop),
        Err(Error::MissingKey)
    );

    engine
        .set_key("anthropic", &format!("  {KEY}\n"))
        .await
        .unwrap();
    assert_eq!(fx.keys.get("anthropic").unwrap().as_deref(), Some(KEY));
    let tested = engine.test("anthropic").await.unwrap();
    assert_eq!(tested.models, 1);
    engine
        .set_default("anthropic", "claude-opus-5-5")
        .await
        .unwrap();

    let mut everything = serde_json::to_string(&engine.providers().await).unwrap();
    everything += &serde_json::to_string(&tested).unwrap();
    everything += &serde_json::to_string(&engine.models("anthropic").await.unwrap()).unwrap();
    everything += &serde_json::to_string(&engine.default_model()).unwrap();
    everything += &std::fs::read_to_string(fx.dir.join(settings::FILE)).unwrap();
    assert!(!everything.contains(KEY), "{everything}");
    assert!(!everything.contains("0123456789abcdef"));
    let listed = engine.providers().await;
    assert_eq!(listed.keychain, KeychainStatus::Ok);
    let listed = listed.providers;
    let anthropic = listed.iter().find(|p| p.id == "anthropic").unwrap();
    assert!(anthropic.has_key && anthropic.enabled);

    engine.delete_key("anthropic").await.unwrap();
    assert_eq!(fx.keys.get("anthropic"), Ok(None));
    assert_eq!(engine.default_model(), None);
    let listed = engine.providers().await.providers;
    assert!(listed.iter().all(|p| !p.has_key && !p.enabled));
}

#[tokio::test]
async fn settings_persist_and_a_damaged_file_means_defaults() {
    let fx = fixture();
    let engine = fx.engine(&[]);
    engine.set_key("openai", KEY).await.unwrap();
    engine.set_default("openai", "gpt-4o").await.unwrap();
    drop(engine);
    let reopened = fx.engine(&[]);
    assert_eq!(
        reopened.default_model(),
        Some(Selection {
            provider: "openai".into(),
            model: "gpt-4o".into()
        })
    );
    assert!(reopened.read(|s| s.is_enabled("openai")));
    std::fs::write(fx.dir.join(settings::FILE), b"{ not json").unwrap();
    assert_eq!(fx.engine(&[]).default_model(), None);
}

#[tokio::test]
async fn default_model_needs_a_known_connected_provider_and_a_sane_id() {
    let fx = fixture();
    let engine = fx.engine(&[]);
    assert_eq!(
        engine.set_default("openai", "gpt-4o").await,
        Err(Error::MissingKey)
    );
    assert_eq!(
        engine.set_default("nope", "x").await,
        Err(Error::UnknownProvider)
    );
    assert_eq!(
        engine.set_default("ollama", "has space").await,
        Err(Error::InvalidInput)
    );
    assert_eq!(
        engine.set_default("ollama", "").await,
        Err(Error::InvalidInput)
    );
    engine.set_default("ollama", "llama3.2:3b").await.unwrap();
}

#[tokio::test]
async fn local_base_urls_are_editable_only_for_local_providers() {
    let fx = fixture();
    let engine = fx.engine(&[]);
    assert_eq!(
        engine
            .set_base_url("ollama", "http://localhost:9999/v1/")
            .unwrap(),
        "http://localhost:9999/v1"
    );
    assert_eq!(
        engine
            .set_base_url("ollama", "http://example.com")
            .unwrap_err(),
        Error::InvalidUrl
    );
    assert_eq!(
        engine
            .set_base_url("openai", "http://localhost:1")
            .unwrap_err(),
        Error::InvalidInput
    );
    assert_eq!(
        engine.set_base_url("ollama", "").unwrap(),
        "http://localhost:11434/v1"
    );
}

#[tokio::test]
async fn local_provider_check_enables_it_and_chats_without_a_key() {
    let wire = openai_chunk("Сәлем")
        + "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
    let server = mock(vec![
        (
            "/models",
            reply(
                200,
                json!({"data": [{"id": "llama3.2:3b"}, {"id": "nomic-embed-text"}]}),
            ),
        ),
        ("/chat/completions", sse(&wire)),
    ])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    assert!(!engine.read(|s| s.is_enabled("ollama")));
    assert_eq!(engine.test("ollama").await.unwrap().models, 1);
    assert!(engine.read(|s| s.is_enabled("ollama")));

    let (_, events) = collect(&engine, request("ollama", "llama3.2:3b")).await;
    assert_eq!(text_of(&events), "Сәлем");
    assert!(matches!(
        events.last(),
        Some(ChatEvent::Done {
            stop_reason: StopReason::EndTurn,
            ..
        })
    ));
    assert!(!server.last().headers.contains_key("authorization"));
}

#[tokio::test]
async fn chat_uses_the_default_model_and_validates_input() {
    let wire = openai_chunk("ok") + "data: [DONE]\n\n";
    let server = mock(vec![("/chat/completions", sse(&wire))]).await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("lmstudio", &server.base)]));
    let bare = || ChatRequest {
        provider: None,
        model: None,
        messages: vec![user("hi")],
        system: None,
    };
    let noop = |_: ChatEvent| ();
    assert_eq!(
        engine.chat(bare(), noop).await.map(drop),
        Err(Error::NoModel)
    );
    engine.set_default("lmstudio", "qwen").await.unwrap();

    assert_eq!(
        engine
            .chat(
                ChatRequest {
                    messages: vec![],
                    ..bare()
                },
                noop
            )
            .await
            .map(drop),
        Err(Error::InvalidInput)
    );
    let prefill = ChatRequest {
        messages: vec![
            user("hi"),
            Message {
                role: Role::Assistant,
                content: "Sure,".into(),
            },
        ],
        ..bare()
    };
    assert_eq!(
        engine.chat(prefill, noop).await.map(drop),
        Err(Error::InvalidInput)
    );
    let huge = ChatRequest {
        messages: vec![user(&"x".repeat(MAX_TEXT_BYTES + 1))],
        ..bare()
    };
    assert_eq!(
        engine.chat(huge, noop).await.map(drop),
        Err(Error::InvalidInput)
    );
    assert_eq!(
        engine
            .chat(
                ChatRequest {
                    provider: Some("openai".into()),
                    ..bare()
                },
                noop
            )
            .await
            .map(drop),
        Err(Error::NoModel)
    );
    assert_eq!(
        engine
            .chat(
                ChatRequest {
                    provider: Some("openai".into()),
                    model: Some("gpt-4o".into()),
                    ..bare()
                },
                noop
            )
            .await
            .map(drop),
        Err(Error::MissingKey)
    );

    let (_, events) = collect(&engine, bare()).await;
    assert_eq!(text_of(&events), "ok");
    assert_eq!(server.body()["model"], "qwen");
}

#[tokio::test]
async fn cancel_mid_stream_ends_with_cancelled_and_clears_the_registry() {
    let server = mock(vec![(
        "/chat/completions",
        Reply::Sse {
            chunks: vec![openai_chunk("first").into_bytes()],
            hold: true,
        },
    )])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    let (tx, mut rx) = mpsc::unbounded_channel();
    let id = engine
        .chat(request("ollama", "llama"), move |e| drop(tx.send(e)))
        .await
        .unwrap();
    assert_eq!(
        rx.recv().await,
        Some(ChatEvent::Delta {
            text: "first".into()
        })
    );
    engine.cancel(&id);
    assert_eq!(
        rx.recv().await,
        Some(ChatEvent::Done {
            usage: None,
            stop_reason: StopReason::Cancelled
        })
    );
    assert!(engine.inflight.lock().unwrap().is_empty());
    engine.cancel(&id);
    engine.cancel("unknown");
}

async fn held_engine() -> (Mock, Fixture, Arc<Engine>) {
    let server = mock(vec![(
        "/chat/completions",
        Reply::Sse {
            chunks: vec![openai_chunk("first").into_bytes()],
            hold: true,
        },
    )])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    (server, fx, engine)
}

async fn wait_inflight(engine: &Engine) {
    for _ in 0..200 {
        if !engine.inflight.lock().unwrap().is_empty() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("request never started");
}

#[tokio::test]
async fn complete_rejects_a_request_id_in_flight_and_frees_it_afterwards() {
    let (_server, _fx, engine) = held_engine().await;
    let first = {
        let engine = engine.clone();
        tokio::spawn(async move { engine.complete(request("ollama", "llama"), "r1").await })
    };
    wait_inflight(&engine).await;
    let second = engine.complete(request("ollama", "llama"), "r1").await;
    assert_eq!(second.unwrap_err(), Error::InvalidInput);
    assert_eq!(engine.inflight.lock().unwrap().len(), 1);
    engine.cancel("r1");
    let done = first.await.unwrap().unwrap();
    assert_eq!(done.stop_reason, StopReason::Cancelled);
    assert!(engine.inflight.lock().unwrap().is_empty());
}

#[tokio::test]
async fn complete_is_not_cancelled_by_a_dropped_sender() {
    let (_server, _fx, engine) = held_engine().await;
    let task = {
        let engine = engine.clone();
        tokio::spawn(async move { engine.complete(request("ollama", "llama"), "r1").await })
    };
    wait_inflight(&engine).await;
    drop(engine.inflight.lock().unwrap().remove("r1"));
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(!task.is_finished());
    task.abort();
}

#[tokio::test]
async fn stream_failure_arrives_as_an_error_event() {
    let server = mock(vec![("/chat/completions", reply(429, json!({})))]).await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    let (_, events) = collect(&engine, request("ollama", "llama")).await;
    assert_eq!(
        events,
        vec![ChatEvent::Error {
            error: Error::RateLimited
        }]
    );
    assert!(engine.inflight.lock().unwrap().is_empty());
}

#[tokio::test]
async fn anthropic_chat_goes_through_the_engine_with_fallbacks() {
    let server = mock(vec![(
        "/v1/messages",
        sse(&anthropic_wire(&["Сәлем"], "end_turn")),
    )])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("anthropic", &server.base)]));
    engine.set_key("anthropic", KEY).await.unwrap();
    let (_, events) = collect(&engine, request("anthropic", "claude-opus-5-5")).await;
    assert_eq!(text_of(&events), "Сәлем");
    assert_eq!(server.body()["fallbacks"], "default");
}

/// The opener may open https pages on the registry's own hosts and nothing else.
#[test]
fn opener_scope_covers_exactly_the_registry_key_pages() {
    let capability: Value =
        serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap();
    let scoped = capability["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["identifier"] == "opener:allow-open-url")
        .expect("scoped opener permission");
    let patterns: Vec<glob::Pattern> = scoped["allow"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| glob::Pattern::new(entry["url"].as_str().unwrap()).unwrap())
        .collect();
    let allowed = |url: &str| patterns.iter().any(|p| p.matches(url));
    for p in &registry::PROVIDERS {
        assert!(allowed(p.key_url), "{}", p.key_url);
    }
    for hosts in [
        "https://platform.openai.com/api-keys",
        "https://lmstudio.ai",
    ] {
        assert!(allowed(hosts));
    }
    for bad in [
        "http://platform.openai.com/api-keys",
        "https://platform.openai.com.evil.com/",
        "https://evil.com/https://platform.openai.com/",
        "https://openai.com/",
        "file:///etc/passwd",
        "mailto:a@b.c",
        "javascript:alert(1)",
    ] {
        assert!(!allowed(bad), "{bad}");
    }
    assert!(!capability["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .any(|p| p == "opener:default"));
}

#[tokio::test]
async fn chat_frees_its_request_id_when_the_task_panics() {
    let (_server, _fx, engine) = held_engine().await;
    engine
        .chat(request("ollama", "llama"), |event| {
            if matches!(event, ChatEvent::Delta { .. }) {
                panic!("emit failed");
            }
        })
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(50)).await;
    for _ in 0..200 {
        if engine.inflight.lock().unwrap().is_empty() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("request id leaked");
}

#[test]
fn the_request_guard_unregisters_on_an_early_return() {
    fn fail_early(engine: &Arc<Engine>) -> Result<()> {
        let _registered = engine.register("r1")?;
        Err(Error::Offline)
    }
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[]));
    assert_eq!(fail_early(&engine), Err(Error::Offline));
    assert!(engine.inflight.lock().unwrap().is_empty());
}

#[test]
fn chat_frees_its_request_id_when_its_task_never_runs() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[]));
    // A local provider needs no key, so `chat` returns before its task is first polled.
    runtime
        .block_on(engine.chat(request("ollama", "llama"), drop))
        .unwrap();
    assert_eq!(engine.inflight.lock().unwrap().len(), 1);
    // Shutting the runtime down drops the task unpolled.
    drop(runtime);
    assert!(engine.inflight.lock().unwrap().is_empty());
}

#[test]
fn a_late_drop_leaves_a_newer_request_with_the_same_id_cancellable() {
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[]));
    let (old, _) = engine.register("r1").unwrap();
    engine.cancel("r1");
    let (_new, mut cancelled) = engine.register("r1").unwrap();
    drop(old);
    assert!(engine.inflight.lock().unwrap().contains_key("r1"));
    engine.cancel("r1");
    assert_eq!(cancelled.try_recv(), Ok(()));
}

/// A keychain that answers only once the test lets it.
struct SlowKeys(Mutex<std::sync::mpsc::Receiver<()>>);

impl KeyStore for SlowKeys {
    fn get(&self, _: &str) -> Result<Option<String>> {
        // The limit only keeps a failing test from hanging.
        let _ = crate::sync::lock(&self.0).recv_timeout(Duration::from_secs(5));
        Ok(Some(KEY.to_owned()))
    }
    fn set(&self, _: &str, _: &str) -> Result<()> {
        Ok(())
    }
    fn delete(&self, _: &str) -> Result<()> {
        Ok(())
    }
}

#[tokio::test]
async fn a_cancel_during_the_key_lookup_stops_the_request_before_it_is_sent() {
    let server = mock(vec![("/chat/completions", sse("data: [DONE]\n\n"))]).await;
    let fx = fixture();
    let (release, gate) = std::sync::mpsc::channel();
    let mut engine = Engine::new(fx.dir.clone(), Arc::new(SlowKeys(Mutex::new(gate))));
    engine.cloud = http::client(false);
    engine
        .base_overrides
        .insert("openai".into(), server.base.clone());
    let engine = Arc::new(engine);
    let task = {
        let engine = engine.clone();
        tokio::spawn(async move { engine.complete(request("openai", "m"), "r1").await })
    };
    wait_inflight(&engine).await;
    engine.cancel("r1");
    release.send(()).unwrap();
    let done = task.await.unwrap().unwrap();
    assert_eq!(done.stop_reason, StopReason::Cancelled);
    assert!(server.seen.lock().unwrap().is_empty());
}
