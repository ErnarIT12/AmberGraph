mod anthropic;
pub(crate) mod boundary;
mod http;
mod keys;
mod openai;
mod registry;
mod settings;
mod sse;
#[cfg(test)]
pub(crate) mod tests;

use keys::KeyStore;
use registry::{Kind, Protocol, Provider};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use settings::{Selection, Settings};
use std::{
    collections::{hash_map::Entry, HashMap},
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::{ipc::Channel, State};
use tokio::sync::oneshot;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Error {
    UnknownProvider,
    InvalidInput,
    InvalidKeyFormat,
    InvalidUrl,
    KeychainUnavailable,
    MissingKey,
    NoModel,
    InvalidKey,
    Billing,
    ModelNotFound,
    RateLimited,
    ProviderUnavailable,
    BadRequest,
    BadResponse,
    Offline,
    Timeout,
    Io,
}
type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Debug, Serialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    /// Pinned first in pickers.
    pub recommended: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    User,
    Assistant,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Message {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct ChatRequest {
    pub provider: Option<String>,
    pub model: Option<String>,
    pub messages: Vec<Message>,
    pub system: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ResponseFormat {
    JsonObject,
    JsonSchema { schema: serde_json::Value },
}

/// Whether the provider takes both a plain JSON object and a schema as response format.
pub(crate) fn takes_object_and_schema(provider: &str) -> bool {
    registry::find(provider)
        .is_some_and(|p| p.json_support == registry::JsonSupport::ObjectAndSchema)
}

#[derive(Clone, Debug, Default, Deserialize)]
pub struct ChatOptions {
    pub response_format: Option<ResponseFormat>,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
}

/// The IPC request stays flat. Rust callers can pass a plain ChatRequest for the defaults.
#[derive(Debug, Deserialize)]
pub struct ChatWithOptions {
    #[serde(flatten)]
    pub chat: ChatRequest,
    #[serde(flatten)]
    pub options: ChatOptions,
}

impl From<ChatRequest> for ChatWithOptions {
    fn from(chat: ChatRequest) -> Self {
        Self {
            chat,
            options: ChatOptions::default(),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StopReason {
    #[default]
    EndTurn,
    MaxTokens,
    /// The provider's safety system declined to answer.
    Refused,
    Cancelled,
    Other,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct Usage {
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
}

#[derive(Debug, Default)]
pub struct Finish {
    pub usage: Option<Usage>,
    pub stop_reason: StopReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ChatEvent {
    Delta {
        text: String,
    },
    Done {
        usage: Option<Usage>,
        stop_reason: StopReason,
    },
    Error {
        error: Error,
    },
}

/// A whole answer collected from a stream.
#[derive(Debug)]
pub(crate) struct Completion {
    pub text: String,
    pub stop_reason: StopReason,
}

/// A request's place in the in-flight registry. Dropping it frees the place: when the request
/// ends or returns early, panics, or its task is dropped without ever running.
struct Registered {
    engine: Arc<Engine>,
    id: String,
    /// Tells this registration apart from a later one that reuses the id.
    token: u64,
}

impl Drop for Registered {
    fn drop(&mut self) {
        let mut inflight = crate::sync::lock(&self.engine.inflight);
        if inflight
            .get(&self.id)
            .is_some_and(|(token, _)| *token == self.token)
        {
            inflight.remove(&self.id);
        }
    }
}

/// Display name and locality of a provider, for telling the user where text goes.
pub(crate) fn provider_summary(id: &str) -> Option<(&'static str, bool)> {
    registry::find(id).map(|p| (p.name, p.kind == Kind::Local))
}

/// A chat request with provider, model and defaults filled in.
pub struct ResolvedChat {
    pub options: ChatOptions,
    pub model: String,
    pub system: Option<String>,
    pub messages: Vec<Message>,
}

pub struct Endpoint<'a> {
    pub client: &'a Client,
    pub base: &'a str,
    pub key: Option<&'a str>,
}

#[derive(Serialize)]
pub struct ProviderInfo {
    id: &'static str,
    name: &'static str,
    kind: Kind,
    protocol: Protocol,
    default_base_url: &'static str,
    key_url: &'static str,
    key_required: bool,
    /// Never the key itself. False as well when the keychain cannot be read.
    has_key: bool,
    base_url: String,
    enabled: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum KeychainStatus {
    Ok,
    Unavailable,
}

#[derive(Serialize)]
pub struct ProviderList {
    /// `unavailable` means keys cannot be stored or read; `has_key` is then false for every provider.
    keychain: KeychainStatus,
    providers: Vec<ProviderInfo>,
}

#[derive(Serialize)]
pub struct TestResult {
    models: usize,
}

const MAX_MESSAGES: usize = 200;
const MAX_TEXT_BYTES: usize = 2 * 1024 * 1024;
/// The longest answer `complete` collects. Even 128k output tokens, about the most current
/// models write, stay under 1 MiB of text, and an answer past this limit would not fit back
/// into a request as history.
const MAX_ANSWER_BYTES: usize = MAX_TEXT_BYTES;

pub struct Engine {
    dir: PathBuf,
    keys: Arc<dyn KeyStore>,
    settings: Mutex<Settings>,
    cloud: Client,
    local: Client,
    /// Request id → the token of its registration and its cancel signal.
    inflight: Mutex<HashMap<String, (u64, oneshot::Sender<()>)>>,
    next_token: AtomicU64,
    timeouts: http::Timeouts,
    /// Tests point providers at a mock server; production leaves this empty.
    base_overrides: HashMap<String, String>,
}

async fn blocking<T: Send + 'static>(op: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(op)
        .await
        .map_err(|_| Error::Io)?
}

fn provider(id: &str) -> Result<&'static Provider> {
    registry::find(id).ok_or(Error::UnknownProvider)
}

fn valid_model(model: &str) -> bool {
    (1..=200).contains(&model.len()) && model.bytes().all(|b| b.is_ascii_graphic())
}

/// Strict chat templates (Gemma, Mistral and others in Ollama, LM Studio and llama.cpp) answer
/// HTTP 400 unless the turns alternate, starting with the user's. Blank turns are dropped, then
/// neighbours with the same role are joined with a blank line and assistant turns before the
/// first user turn are dropped. `InvalidInput` if nothing is left.
fn normalise(messages: Vec<Message>) -> Result<Vec<Message>> {
    let mut turns: Vec<Message> = Vec::with_capacity(messages.len());
    for message in messages
        .into_iter()
        .filter(|m| !m.content.trim().is_empty())
    {
        match turns.last_mut() {
            Some(last) if last.role == message.role => {
                last.content.push_str("\n\n");
                last.content.push_str(&message.content);
            }
            None if message.role == Role::Assistant => (),
            _ => turns.push(message),
        }
    }
    if turns.is_empty() {
        Err(Error::InvalidInput)
    } else {
        Ok(turns)
    }
}

impl Engine {
    /// Opens the settings in `dir` (the app config directory).
    pub fn new(dir: PathBuf, keys: Arc<dyn KeyStore>) -> Self {
        Self {
            settings: Mutex::new(Settings::load(&dir)),
            dir,
            keys,
            cloud: http::client(true),
            local: http::client(false),
            inflight: Mutex::default(),
            next_token: AtomicU64::default(),
            timeouts: http::CHAT_TIMEOUTS,
            base_overrides: HashMap::new(),
        }
    }

    fn read<R>(&self, f: impl FnOnce(&Settings) -> R) -> R {
        f(&crate::sync::lock(&self.settings))
    }

    /// Applies `f` and persists the result; the in-memory copy changes only if the write works.
    fn update<R>(&self, f: impl FnOnce(&mut Settings) -> R) -> Result<R> {
        let mut guard = crate::sync::lock(&self.settings);
        let mut next = guard.clone();
        let out = f(&mut next);
        next.save(&self.dir)?;
        *guard = next;
        Ok(out)
    }

    /// The registry's address, or a local provider's stored override. The override is checked
    /// again here, so a cloud provider and its key only ever go to the registry's address.
    fn base_url(&self, p: &Provider) -> String {
        self.base_overrides
            .get(p.id)
            .cloned()
            .or_else(|| {
                self.read(|s| {
                    let stored = s.base_urls.get(p.id)?;
                    registry::validate_base_url(p, stored)
                })
            })
            .unwrap_or_else(|| p.base_url.to_owned())
    }

    fn client(&self, p: &Provider) -> &Client {
        if p.kind == Kind::Local {
            &self.local
        } else {
            &self.cloud
        }
    }

    async fn key(&self, p: &'static Provider) -> Result<Option<String>> {
        if !p.key_required {
            return Ok(None);
        }
        let keys = self.keys.clone();
        blocking(move || keys.get(p.id))
            .await?
            .map(Some)
            .ok_or(Error::MissingKey)
    }

    pub async fn providers(&self) -> ProviderList {
        let mut out = Vec::new();
        let mut keychain = KeychainStatus::Ok;
        for p in &registry::PROVIDERS {
            let keys = self.keys.clone();
            let has_key = p.key_required
                && match blocking(move || keys.get(p.id)).await {
                    Ok(key) => key.is_some(),
                    Err(_) => {
                        keychain = KeychainStatus::Unavailable;
                        false
                    }
                };
            out.push(ProviderInfo {
                id: p.id,
                name: p.name,
                kind: p.kind,
                protocol: p.protocol,
                default_base_url: p.base_url,
                key_url: p.key_url,
                key_required: p.key_required,
                has_key,
                base_url: self.base_url(p),
                enabled: self.read(|s| s.is_enabled(p.id)),
            });
        }
        ProviderList {
            keychain,
            providers: out,
        }
    }

    pub async fn set_key(&self, id: &str, key: &str) -> Result<()> {
        let p = provider(id)?;
        if !p.key_required {
            return Err(Error::InvalidInput);
        }
        let key = keys::clean_key(key)?;
        let keys = self.keys.clone();
        blocking(move || keys.set(p.id, &key)).await?;
        self.update(|s| s.set_enabled(p.id, true))
    }

    pub async fn delete_key(&self, id: &str) -> Result<()> {
        let p = provider(id)?;
        let keys = self.keys.clone();
        blocking(move || keys.delete(p.id)).await?;
        self.update(|s| {
            s.set_enabled(p.id, false);
            if s.default.as_ref().is_some_and(|d| d.provider == p.id) {
                s.default = None;
            }
        })
    }

    /// Local providers only; an empty URL restores the default.
    pub fn set_base_url(&self, id: &str, url: &str) -> Result<String> {
        let p = provider(id)?;
        if p.kind != Kind::Local {
            return Err(Error::InvalidInput);
        }
        let url = if url.trim().is_empty() {
            None
        } else {
            Some(registry::validate_base_url(p, url).ok_or(Error::InvalidUrl)?)
        };
        self.update(|s| {
            match &url {
                Some(url) => s.base_urls.insert(p.id.to_owned(), url.clone()),
                None => s.base_urls.remove(p.id),
            };
            s.set_enabled(p.id, false);
        })?;
        Ok(self.base_url(p))
    }

    pub async fn models(&self, id: &str) -> Result<Vec<ModelInfo>> {
        let p = provider(id)?;
        let key = self.key(p).await?;
        let base = self.base_url(p);
        let ep = Endpoint {
            client: self.client(p),
            base: &base,
            key: key.as_deref(),
        };
        match p.protocol {
            Protocol::OpenaiCompatible => openai::list_models(&ep, p).await,
            Protocol::Anthropic => anthropic::list_models(&ep).await,
        }
    }

    /// Lists models; a working local server counts as connected from now on.
    pub async fn test(&self, id: &str) -> Result<TestResult> {
        let models = self.models(id).await?;
        let p = provider(id)?;
        if p.kind == Kind::Local {
            self.update(|s| s.set_enabled(p.id, true))?;
        }
        Ok(TestResult {
            models: models.len(),
        })
    }

    pub async fn set_default(&self, id: &str, model: &str) -> Result<()> {
        let p = provider(id)?;
        if !valid_model(model) {
            return Err(Error::InvalidInput);
        }
        self.key(p).await?;
        let selection = Selection {
            provider: p.id.to_owned(),
            model: model.to_owned(),
        };
        self.update(|s| s.default = Some(selection))
    }

    pub fn default_model(&self) -> Option<Selection> {
        self.read(|s| s.default.clone())
    }

    fn resolve(&self, configured: ChatWithOptions) -> Result<(&'static Provider, ResolvedChat)> {
        let ChatWithOptions {
            chat: request,
            options,
        } = configured;
        let default = self.default_model();
        let id = request
            .provider
            .or_else(|| default.as_ref().map(|d| d.provider.clone()))
            .ok_or(Error::NoModel)?;
        let p = provider(&id)?;
        let model = request
            .model
            .or_else(|| default.filter(|d| d.provider == p.id).map(|d| d.model))
            .ok_or(Error::NoModel)?;
        let bytes: usize = request
            .messages
            .iter()
            .map(|m| m.content.len())
            .sum::<usize>()
            + request.system.as_ref().map_or(0, String::len);
        let valid = valid_model(&model)
            && (1..=MAX_MESSAGES).contains(&request.messages.len())
            && bytes <= MAX_TEXT_BYTES;
        if !valid {
            return Err(Error::InvalidInput);
        }
        if options.max_tokens == Some(0)
            || options
                .temperature
                .is_some_and(|t| !(0.0..=2.0).contains(&t))
        {
            return Err(Error::InvalidInput);
        }
        if let Some(ResponseFormat::JsonSchema { schema }) = &options.response_format {
            if !schema.is_object() || schema.to_string().len() > MAX_TEXT_BYTES - bytes {
                return Err(Error::InvalidInput);
            }
        }
        let messages = normalise(request.messages)?;
        // Providers reject a conversation that ends on the assistant (prefill).
        if messages.last().is_none_or(|m| m.role != Role::User) {
            return Err(Error::InvalidInput);
        }
        let system = request.system.filter(|s| !s.trim().is_empty());
        Ok((
            p,
            ResolvedChat {
                options,
                model,
                system,
                messages,
            },
        ))
    }

    /// Streams one chat through the provider's adapter, handing each text delta to `delta`.
    async fn stream(
        &self,
        p: &'static Provider,
        chat: &ResolvedChat,
        key: Option<&str>,
        delta: impl FnMut(String) -> Result<()>,
    ) -> Result<Finish> {
        let base = self.base_url(p);
        let ep = Endpoint {
            client: self.client(p),
            base: &base,
            key,
        };
        match p.protocol {
            Protocol::OpenaiCompatible => {
                openai::stream_chat(&ep, p, chat, self.timeouts, delta).await
            }
            Protocol::Anthropic => anthropic::stream_chat(&ep, chat, self.timeouts, delta).await,
        }
    }

    /// Holds `id` until the guard is dropped; the receiver fires on `cancel(id)`.
    fn register(self: &Arc<Self>, id: &str) -> Result<(Registered, oneshot::Receiver<()>)> {
        let (cancel, cancelled) = oneshot::channel();
        let token = self.next_token.fetch_add(1, Ordering::Relaxed);
        match crate::sync::lock(&self.inflight).entry(id.to_owned()) {
            Entry::Occupied(_) => return Err(Error::InvalidInput),
            Entry::Vacant(slot) => slot.insert((token, cancel)),
        };
        let guard = Registered {
            engine: self.clone(),
            id: id.to_owned(),
            token,
        };
        Ok((guard, cancelled))
    }

    /// Runs one chat to the end and returns the whole answer. `cancel(request_id)` ends it early
    /// with `StopReason::Cancelled` and the text received so far.
    pub(crate) async fn complete(
        self: &Arc<Self>,
        request: impl Into<ChatWithOptions>,
        request_id: &str,
    ) -> Result<Completion> {
        self.complete_streaming(request, request_id, |_| {}).await
    }

    /// Like `complete`, handing each text delta to `on_delta` as it arrives.
    pub(crate) async fn complete_streaming(
        self: &Arc<Self>,
        request: impl Into<ChatWithOptions>,
        request_id: &str,
        mut on_delta: impl FnMut(&str),
    ) -> Result<Completion> {
        let (p, chat) = self.resolve(request.into())?;
        // Registered first, so a cancel during the key lookup is not lost.
        let (_registered, mut cancelled) = self.register(request_id)?;
        let key = self.key(p).await?;
        let mut text = String::new();
        let mut too_long = false;
        let finish = tokio::select! {
            // A cancel that is already in wins before anything is sent.
            biased;
            Ok(()) = &mut cancelled => None,
            result = self.stream(p, &chat, key.as_deref(), |delta| {
                if text.len() + delta.len() > MAX_ANSWER_BYTES {
                    too_long = true;
                    return Err(Error::BadResponse);
                }
                on_delta(&delta);
                text.push_str(&delta);
                Ok(())
            }) => Some(result),
        };
        // Checked here as well: `for_each_event` forgives a `BadResponse` from a last event
        // that came without its blank line.
        if too_long {
            return Err(Error::BadResponse);
        }
        match finish {
            Some(result) => result.map(|finish| Completion {
                text,
                stop_reason: finish.stop_reason,
            }),
            None => Ok(Completion {
                text,
                stop_reason: StopReason::Cancelled,
            }),
        }
    }

    /// Validates the request, then streams in a background task. Failures before the first byte
    /// are returned; everything later arrives as events through `emit`.
    pub async fn chat(
        self: &Arc<Self>,
        request: impl Into<ChatWithOptions>,
        emit: impl Fn(ChatEvent) + Send + Sync + 'static,
    ) -> Result<String> {
        let (p, chat) = self.resolve(request.into())?;
        let id = uuid::Uuid::new_v4().to_string();
        let (registered, cancelled) = self.register(&id)?;
        let key = self.key(p).await?;
        let engine = self.clone();
        tokio::spawn(async move {
            let run = engine.stream(p, &chat, key.as_deref(), |text| {
                emit(ChatEvent::Delta { text });
                Ok(())
            });
            let last = tokio::select! {
                biased;
                _ = cancelled => ChatEvent::Done { usage: None, stop_reason: StopReason::Cancelled },
                result = run => match result {
                    Ok(finish) => ChatEvent::Done { usage: finish.usage, stop_reason: finish.stop_reason },
                    Err(error) => ChatEvent::Error { error },
                },
            };
            drop(registered);
            emit(last);
        });
        Ok(id)
    }

    /// Cancelling an unknown or finished request is not an error.
    pub fn cancel(&self, request_id: &str) {
        if let Some((_, cancel)) = crate::sync::lock(&self.inflight).remove(request_id) {
            let _ = cancel.send(());
        }
    }
}

type Ai<'a> = State<'a, Arc<Engine>>;

#[tauri::command]
pub async fn list_providers(ai: Ai<'_>) -> Result<ProviderList> {
    Ok(ai.providers().await)
}
#[tauri::command]
pub async fn set_api_key(ai: Ai<'_>, provider: String, key: String) -> Result<()> {
    ai.set_key(&provider, &key).await
}
#[tauri::command]
pub async fn delete_api_key(ai: Ai<'_>, provider: String) -> Result<()> {
    ai.delete_key(&provider).await
}
#[tauri::command]
pub async fn set_base_url(ai: Ai<'_>, provider: String, base_url: String) -> Result<String> {
    ai.set_base_url(&provider, &base_url)
}
#[tauri::command]
pub async fn test_provider(ai: Ai<'_>, provider: String) -> Result<TestResult> {
    ai.test(&provider).await
}
#[tauri::command]
pub async fn list_models(ai: Ai<'_>, provider: String) -> Result<Vec<ModelInfo>> {
    ai.models(&provider).await
}
#[tauri::command]
pub async fn set_default_model(ai: Ai<'_>, provider: String, model: String) -> Result<()> {
    ai.set_default(&provider, &model).await
}
#[tauri::command]
pub async fn get_default_model(ai: Ai<'_>) -> Result<Option<Selection>> {
    Ok(ai.default_model())
}
#[tauri::command]
pub async fn chat_stream(
    ai: Ai<'_>,
    request: ChatWithOptions,
    on_event: Channel<ChatEvent>,
) -> Result<String> {
    ai.inner()
        .chat(request, move |event| {
            let _ = on_event.send(event);
        })
        .await
}
#[tauri::command]
pub fn cancel_chat(ai: Ai<'_>, request_id: String) {
    ai.cancel(&request_id);
}

/// Registers the engine as Tauri state. Keys use the OS keychain.
pub fn init(app: &tauri::App) -> std::result::Result<(), Box<dyn std::error::Error>> {
    use tauri::Manager;
    let dir = app.path().app_config_dir()?;
    app.manage(Arc::new(Engine::new(dir, Arc::new(keys::Keychain))));
    Ok(())
}
