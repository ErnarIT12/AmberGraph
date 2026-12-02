//! OpenAI-compatible adapter: OpenAI, Gemini, xAI, DeepSeek, OpenRouter, Ollama, LM Studio.
use super::{
    http::{self, Flow, Timeouts},
    registry::{JsonSupport, Provider},
    Endpoint, Error, Finish, ModelInfo, ResolvedChat, ResponseFormat, Result, Role, StopReason,
    Usage,
};
use serde::Deserialize;
use serde_json::{json, Value};

const NOT_CHAT: [&str; 14] = [
    "embed",
    "whisper",
    "tts",
    "dall-e",
    "moderation",
    "transcribe",
    "realtime",
    "imagen",
    "veo",
    "aqa",
    "rerank",
    "davinci",
    "babbage",
    "image",
];

/// Heuristic: the model lists mix chat models with embeddings, speech and image models.
fn chat_capable(provider: &str, id: &str) -> bool {
    let id = id.to_ascii_lowercase();
    if NOT_CHAT.iter().any(|word| id.contains(word)) {
        return false;
    }
    provider != "openai"
        || id.starts_with("gpt-")
        || id.starts_with("chatgpt-")
        || (id.starts_with('o') && id[1..].starts_with(|c: char| c.is_ascii_digit()))
}

#[derive(Deserialize)]
struct List {
    data: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    id: String,
    name: Option<String>,
}

pub async fn list_models(ep: &Endpoint<'_>, provider: &Provider) -> Result<Vec<ModelInfo>> {
    let mut request = ep
        .client
        .get(format!("{}/models", ep.base))
        .timeout(http::SHORT_TIMEOUT);
    if let Some(key) = ep.key {
        request = request.bearer_auth(key);
    }
    let response = request
        .send()
        .await
        .map_err(|e| http::transport_error(&e))?;
    let body = http::read_list(http::check(response)?).await?;
    let list: List = serde_json::from_slice(&body).map_err(|_| Error::BadResponse)?;
    let mut models: Vec<ModelInfo> = list
        .data
        .into_iter()
        .map(|entry| Entry {
            // Gemini lists "models/<id>" but chats with the bare id.
            id: entry
                .id
                .strip_prefix("models/")
                .unwrap_or(&entry.id)
                .to_owned(),
            name: entry.name,
        })
        .filter(|entry| chat_capable(provider.id, &entry.id))
        .map(|entry| ModelInfo {
            name: entry.name.unwrap_or_else(|| entry.id.clone()),
            id: entry.id,
            recommended: false,
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    models.dedup_by(|a, b| a.id == b.id);
    Ok(models)
}

/// OpenAI's reasoning models (o1, o3, o4-mini, gpt-5) reject a custom temperature with a 400.
/// `gpt-5-chat` models still take one.
/// https://platform.openai.com/docs/guides/reasoning
fn is_reasoning_model(model: &str) -> bool {
    let id = model.to_ascii_lowercase();
    (id.starts_with('o') && id[1..].starts_with(|c: char| c.is_ascii_digit()))
        || (id.starts_with("gpt-5") && !id.contains("chat"))
}

pub(super) fn body(provider: &Provider, chat: &ResolvedChat) -> Value {
    let system = chat
        .system
        .iter()
        .map(|text| json!({"role": "system", "content": text}));
    let messages = chat.messages.iter().map(|m| {
        let role = match m.role {
            Role::User => "user",
            Role::Assistant => "assistant",
        };
        json!({"role": role, "content": m.content})
    });
    let mut body = json!({
        "model": chat.model,
        "messages": system.chain(messages).collect::<Vec<_>>(),
        "stream": true,
    });
    if provider.stream_usage {
        body["stream_options"] = json!({"include_usage": true});
    }
    if let Some(format) = &chat.options.response_format {
        match (provider.json_support, format) {
            (JsonSupport::NativeSchema, ResponseFormat::JsonObject) => {}
            (JsonSupport::Object, _)
            | (JsonSupport::ObjectAndSchema, ResponseFormat::JsonObject) => {
                body["response_format"] = json!({"type": "json_object"});
            }
            (JsonSupport::SchemaOnly, ResponseFormat::JsonObject) => {
                body["response_format"] = json!({"type": "json_schema", "json_schema": {
                    "name": "response", "schema": {"type": "object", "additionalProperties": true}
                }});
            }
            (_, ResponseFormat::JsonSchema { schema }) => {
                body["response_format"] = json!({"type": "json_schema", "json_schema": {
                    "name": "response", "strict": true, "schema": schema
                }});
            }
        }
    }
    let fixed_sampling = provider.id == "openai" && is_reasoning_model(&chat.model);
    if let Some(temperature) = chat.options.temperature.filter(|_| !fixed_sampling) {
        body["temperature"] = json!(temperature);
    }
    if let Some(limit) = chat.options.max_tokens {
        body[provider.token_limit_field] = json!(limit);
    }
    body
}

/// Error object inside a 200 stream, for example `{"error": {"code": 429}}` or a string code.
fn stream_error(value: &Value) -> Error {
    let code = &value["error"]["code"];
    if let Some(status) = code.as_u64().and_then(|n| u16::try_from(n).ok()) {
        if let Ok(status) = reqwest::StatusCode::from_u16(status) {
            return http::status_error(status);
        }
    }
    match code.as_str().or(value["error"]["type"].as_str()) {
        Some("invalid_api_key") => Error::InvalidKey,
        Some("model_not_found") => Error::ModelNotFound,
        Some("rate_limit_exceeded") => Error::RateLimited,
        Some("insufficient_quota") => Error::Billing,
        _ => Error::ProviderUnavailable,
    }
}

fn stop_reason(finish: &str) -> StopReason {
    match finish {
        "stop" | "tool_calls" | "function_call" => StopReason::EndTurn,
        "length" => StopReason::MaxTokens,
        "content_filter" => StopReason::Refused,
        _ => StopReason::Other,
    }
}

pub async fn stream_chat(
    ep: &Endpoint<'_>,
    provider: &Provider,
    chat: &ResolvedChat,
    timeouts: Timeouts,
    mut delta: impl FnMut(String) -> Result<()>,
) -> Result<Finish> {
    let mut request = http::post_json(
        ep.client,
        &format!("{}/chat/completions", ep.base),
        &body(provider, chat),
    );
    if let Some(key) = ep.key {
        request = request.bearer_auth(key);
    }
    let response = http::send(request, timeouts.headers).await?;

    let mut finish = Finish::default();
    let mut finished = false;
    let mut done = false;
    http::for_each_event(response, timeouts.idle, |event| {
        if event.data.trim() == "[DONE]" {
            done = true;
            return Ok(Flow::Stop);
        }
        let value: Value = serde_json::from_str(&event.data).map_err(|_| Error::BadResponse)?;
        if value.get("error").is_some_and(|e| !e.is_null()) {
            return Err(stream_error(&value));
        }
        let choice = &value["choices"][0];
        if let Some(text) = choice["delta"]["content"]
            .as_str()
            .filter(|t| !t.is_empty())
        {
            delta(text.to_owned())?;
        }
        if let Some(reason) = choice["finish_reason"].as_str() {
            finish.stop_reason = stop_reason(reason);
            finished = true;
        }
        if let Some(usage) = value.get("usage").filter(|u| u.is_object()) {
            finish.usage = Some(Usage {
                input_tokens: usage["prompt_tokens"].as_u64(),
                output_tokens: usage["completion_tokens"].as_u64(),
            });
        }
        Ok(Flow::Continue)
    })
    .await?;
    // A stream that ends without [DONE] or a finish reason was cut off.
    if done || finished {
        Ok(finish)
    } else {
        Err(Error::BadResponse)
    }
}
