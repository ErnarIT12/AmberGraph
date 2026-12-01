use serde::Serialize;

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
}

pub const PROVIDERS: [Provider; 8] = [
    Provider {
        id: "openai",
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

/// The rules for a base URL override, applied when it is set and again when `ai.json` is loaded.
/// Returns the URL to store, without surrounding spaces or trailing slashes.
/// - Cloud providers take none: they are only reached at their address above, so an edited
///   file cannot send their API keys elsewhere.
/// - Local providers take `http` or `https` on this computer (`localhost`, `127.0.0.1` or
///   `[::1]`), a port from 1 to 65535 if any, and no credentials, query or fragment.
pub fn validate_base_url(provider: &Provider, raw: &str) -> Option<String> {
    if provider.kind != Kind::Local {
        return None;
    }
    let url = raw.trim().trim_end_matches('/');
    let (scheme, rest) = url.split_once("://")?;
    if !matches!(scheme, "http" | "https")
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    let authority = rest.split(['/', '?', '#']).next()?;
    if authority.is_empty() || authority.contains('@') || rest.contains(['?', '#']) {
        return None;
    }
    let host = match authority.strip_prefix('[') {
        Some(v6) => {
            let (host, tail) = v6.split_once(']')?;
            if !(tail.is_empty() || tail.strip_prefix(':').is_some_and(valid_port)) {
                return None;
            }
            host
        }
        None => match authority.split_once(':') {
            Some((host, port)) if valid_port(port) => host,
            Some(_) => return None,
            None => authority,
        },
    };
    if !matches!(host, "localhost" | "127.0.0.1" | "::1") {
        return None;
    }
    Some(url.to_owned())
}

/// Digits only (`parse` alone would take a `+`), from 1 to 65535.
fn valid_port(port: &str) -> bool {
    port.bytes().all(|b| b.is_ascii_digit()) && port.parse::<u16>().is_ok_and(|n| n > 0)
}
