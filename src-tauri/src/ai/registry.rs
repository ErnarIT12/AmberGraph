use reqwest::Url;
use serde::Serialize;
use std::net::Ipv4Addr;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    ApiKey,
    Local,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Protocol {
    OpenaiCompatible,
    Anthropic,
}

/// Response formats accepted by the provider's chat endpoint.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JsonSupport {
    Object,
    ObjectAndSchema,
    SchemaOnly,
    /// Native schema output (`output_config.format`); a plain object request is left to the prompt.
    NativeSchema,
}

/// Static description of one provider. A future `Kind::Cli` slots in here without touching adapters.
#[derive(Debug, PartialEq, Eq)]
pub struct Provider {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: Kind,
    pub protocol: Protocol,
    pub base_url: &'static str,
    /// Page where the user creates an API key (or the product page for local servers).
    pub key_url: &'static str,
    pub key_required: bool,
    /// Ask OpenAI-style servers for token usage in the final stream chunk.
    pub stream_usage: bool,
    pub json_support: JsonSupport,
    pub token_limit_field: &'static str,
}

pub const PROVIDERS: [Provider; 8] = [
    Provider {
        id: "openai",
        json_support: JsonSupport::ObjectAndSchema,
        token_limit_field: "max_completion_tokens",
        name: "OpenAI",
        kind: Kind::ApiKey,
        protocol: Protocol::OpenaiCompatible,
        base_url: "https://api.openai.com/v1",
        key_url: "https://platform.openai.com/api-keys",
        key_required: true,
        stream_usage: true,
    },
    Provider {
        id: "anthropic",
        json_support: JsonSupport::NativeSchema,
        token_limit_field: "max_tokens",
        name: "Anthropic",
        kind: Kind::ApiKey,
        protocol: Protocol::Anthropic,
        base_url: "https://api.anthropic.com",
        key_url: "https://platform.claude.com/settings/keys",
        key_required: true,
        stream_usage: false,
    },
    Provider {
        id: "gemini",
        json_support: JsonSupport::ObjectAndSchema,
        token_limit_field: "max_tokens",
        name: "Google Gemini",
        kind: Kind::ApiKey,
        protocol: Protocol::OpenaiCompatible,
        base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
        key_url: "https://aistudio.google.com/apikey",
        key_required: true,
        stream_usage: false,
    },
    Provider {
        id: "xai",
        json_support: JsonSupport::ObjectAndSchema,
        token_limit_field: "max_completion_tokens",
        name: "xAI Grok",
        kind: Kind::ApiKey,
        protocol: Protocol::OpenaiCompatible,
        base_url: "https://api.x.ai/v1",
        key_url: "https://console.x.ai",
        key_required: true,
        stream_usage: true,
    },
    Provider {
        id: "deepseek",
        json_support: JsonSupport::Object,
        token_limit_field: "max_tokens",
        name: "DeepSeek",
        kind: Kind::ApiKey,
        protocol: Protocol::OpenaiCompatible,
        base_url: "https://api.deepseek.com",
        key_url: "https://platform.deepseek.com/api_keys",
        key_required: true,
        stream_usage: true,
    },
    Provider {
        id: "openrouter",
        json_support: JsonSupport::ObjectAndSchema,
        token_limit_field: "max_tokens",
        name: "OpenRouter",
        kind: Kind::ApiKey,
        protocol: Protocol::OpenaiCompatible,
        base_url: "https://openrouter.ai/api/v1",
        key_url: "https://openrouter.ai/keys",
        key_required: true,
        stream_usage: true,
    },
    Provider {
        id: "ollama",
        json_support: JsonSupport::ObjectAndSchema,
        token_limit_field: "max_tokens",
        name: "Ollama",
        kind: Kind::Local,
        protocol: Protocol::OpenaiCompatible,
        base_url: "http://localhost:11434/v1",
        key_url: "https://ollama.com/download",
        key_required: false,
        stream_usage: true,
    },
    Provider {
        id: "lmstudio",
        json_support: JsonSupport::SchemaOnly,
        token_limit_field: "max_tokens",
        name: "LM Studio",
        kind: Kind::Local,
        protocol: Protocol::OpenaiCompatible,
        base_url: "http://localhost:1234/v1",
        key_url: "https://lmstudio.ai",
        key_required: false,
        stream_usage: true,
    },
];

pub fn find(id: &str) -> Option<&'static Provider> {
    PROVIDERS.iter().find(|p| p.id == id)
}

/// Anthropic models shown first, in this order.
pub const ANTHROPIC_RECOMMENDED: [&str; 4] = [
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-haiku-5-5",
    "claude-fable-5-2",
];

/// Models whose safety classifiers may decline a request: ask for server-side fallbacks.
pub fn anthropic_wants_fallbacks(model: &str) -> bool {
    ["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"]
        .iter()
        .any(|m| model.starts_with(m))
}

const MAX_BASE_URL_BYTES: usize = 512;

/// The rules for a base URL override, applied when it is set, when `ai.json` is loaded and
/// when it is used. Returns the URL to store, without surrounding spaces or trailing slashes.
/// - Cloud providers take none: they are only reached at their address above, so an edited
///   file cannot send their API keys elsewhere.
/// - Local providers take `http` or `https` on this computer (`localhost`, `127.0.0.0/8` or
///   `[::1]`, spelled plainly), a port from 1 to 65535 if any, no credentials, query or
///   fragment, and at most 512 bytes.
pub fn validate_base_url(provider: &Provider, raw: &str) -> Option<String> {
    if provider.kind != Kind::Local {
        return None;
    }
    let url = raw.trim().trim_end_matches('/');
    // The URL parser would silently drop tabs and newlines.
    if url.len() > MAX_BASE_URL_BYTES || url.contains(|c: char| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    let parsed = Url::parse(url).ok()?;
    if !matches!(parsed.scheme(), "http" | "https")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return None;
    }
    let host = parsed.host_str()?;
    let loopback = matches!(host, "localhost" | "[::1]")
        || host.parse::<Ipv4Addr>().is_ok_and(|ip| ip.is_loopback());
    // The parser also reads `2130706433`, `0x7f.1` or `LOCALHOST` as this computer, so the host
    // must be written as the parser prints it, followed by nothing but a port and a path.
    let after_host = url
        .strip_prefix(parsed.scheme())?
        .strip_prefix("://")?
        .strip_prefix(host)?
        .split('/')
        .next()?;
    let port_ok = after_host.is_empty() || after_host.strip_prefix(':').is_some_and(valid_port);
    (loopback && port_ok).then(|| url.to_owned())
}

/// Digits only (`parse` alone would take a `+`), from 1 to 65535.
fn valid_port(port: &str) -> bool {
    port.bytes().all(|b| b.is_ascii_digit()) && port.parse::<u16>().is_ok_and(|n| n > 0)
}
