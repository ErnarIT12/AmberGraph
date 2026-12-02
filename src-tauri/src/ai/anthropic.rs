//! Anthropic Messages API over raw HTTP (there is no official Rust SDK).
use super::{
    http::{self, Flow, Timeouts},
    registry::{self, ANTHROPIC_RECOMMENDED},
    Endpoint, Error, Finish, ModelInfo, ResolvedChat, ResponseFormat, Result, Role, StopReason,
    Usage,
};
use reqwest::RequestBuilder;
use serde::Deserialize;
use serde_json::{json, Value};

const VERSION: &str = "2026-10-21";
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";
const DEFAULT_MAX_TOKENS: u32 = 16_000;

fn headers(request: RequestBuilder, key: Option<&str>) -> RequestBuilder {
    let request = request.header("anthropic-version", VERSION);
    match key {
        Some(key) => request.header("x-api-key", key),
        None => request,
    }
}

#[derive(Deserialize)]
struct List {
    data: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    id: String,
    display_name: Option<String>,
}

pub async fn list_models(ep: &Endpoint<'_>) -> Result<Vec<ModelInfo>> {
    let request = ep
        .client
        .get(format!("{}/v1/models?limit=1000", ep.base))
        .timeout(http::SHORT_TIMEOUT);
    let response = headers(request, ep.key)
        .send()
        .await
        .map_err(|e| http::transport_error(&e))?;
    let body = http::read_list(http::check(response)?).await?;
    let list: List = serde_json::from_slice(&body).map_err(|_| Error::BadResponse)?;
    let mut models: Vec<ModelInfo> = list
        .data
        .into_iter()
        .map(|entry| ModelInfo {
            recommended: ANTHROPIC_RECOMMENDED.contains(&entry.id.as_str()),
            name: entry.display_name.unwrap_or_else(|| entry.id.clone()),
            id: entry.id,
        })
        .collect();
    // Pinned models first, in the recommended order; the rest keep the API's order (newest first).
    models.sort_by_key(|m| {
        ANTHROPIC_RECOMMENDED
            .iter()
            .position(|id| *id == m.id)
            .unwrap_or(ANTHROPIC_RECOMMENDED.len())
    });
    Ok(models)
}

// The pinned 2026-10-21 API rejects temperature at every value, even for older models.
// https://platform.claude.com/docs/en/about-claude/model-deprecations
pub(super) fn body(chat: &ResolvedChat) -> Value {
    let messages: Vec<Value> = chat
        .messages
        .iter()
        .map(|m| {
            let role = match m.role {
                Role::User => "user",
                Role::Assistant => "assistant",
            };
            json!({"role": role, "content": m.content})
        })
        .collect();
    let mut body = json!({
        "model": chat.model,
        "max_tokens": chat.options.max_tokens.unwrap_or(DEFAULT_MAX_TOKENS),
        "stream": true,
        "messages": messages,
    });
    if let Some(system) = &chat.system {
        body["system"] = json!(system);
    }
    // Native structured output; a plain JSON object request is left to the prompt.
    // https://platform.claude.com/docs/en/build-with-claude/structured-outputs
    if let Some(ResponseFormat::JsonSchema { schema }) = &chat.options.response_format {
        body["output_config"] = json!({"format": {"type": "json_schema", "schema": schema}});
    }
    if registry::anthropic_wants_fallbacks(&chat.model) {
        body["fallbacks"] = json!("default");
    }
    body
}

fn error_type(kind: &str) -> Error {
    match kind {
        "authentication_error" | "permission_error" => Error::InvalidKey,
        "billing_error" => Error::Billing,
        "not_found_error" => Error::ModelNotFound,
        "rate_limit_error" => Error::RateLimited,
        "invalid_request_error" | "request_too_large" => Error::BadRequest,
        _ => Error::ProviderUnavailable,
    }
}

fn stop_reason(reason: &str) -> StopReason {
    match reason {
        "end_turn" | "stop_sequence" | "tool_use" | "pause_turn" => StopReason::EndTurn,
        "max_tokens" | "model_context_window_exceeded" => StopReason::MaxTokens,
        "refusal" => StopReason::Refused,
        _ => StopReason::Other,
    }
}

pub async fn stream_chat(
    ep: &Endpoint<'_>,
    chat: &ResolvedChat,
    timeouts: Timeouts,
    mut delta: impl FnMut(String) -> Result<()>,
) -> Result<Finish> {
    let mut request = headers(
        http::post_json(ep.client, &format!("{}/v1/messages", ep.base), &body(chat)),
        ep.key,
    );
    if registry::anthropic_wants_fallbacks(&chat.model) {
        request = request.header("anthropic-beta", FALLBACK_BETA);
    }
    let response = http::send(request, timeouts.headers).await?;

    let mut finish = Finish::default();
    let mut usage = Usage::default();
    let mut stopped = false;
    http::for_each_event(response, timeouts.idle, |event| {
        let value: Value = serde_json::from_str(&event.data).map_err(|_| Error::BadResponse)?;
        match value["type"].as_str() {
            Some("content_block_delta") => {
                if let Some(text) = value["delta"]["text"].as_str().filter(|t| !t.is_empty()) {
                    delta(text.to_owned())?;
                }
            }
            Some("message_start") => {
                usage.input_tokens = value["message"]["usage"]["input_tokens"].as_u64();
                usage.output_tokens = value["message"]["usage"]["output_tokens"].as_u64();
            }
            Some("message_delta") => {
                if let Some(reason) = value["delta"]["stop_reason"].as_str() {
                    finish.stop_reason = stop_reason(reason);
                }
                let tokens = &value["usage"];
                usage.input_tokens = tokens["input_tokens"].as_u64().or(usage.input_tokens);
                usage.output_tokens = tokens["output_tokens"].as_u64().or(usage.output_tokens);
            }
            Some("message_stop") => {
                stopped = true;
                return Ok(Flow::Stop);
            }
            Some("error") => return Err(error_type(value["error"]["type"].as_str().unwrap_or(""))),
            _ => (),
        }
        Ok(Flow::Continue)
    })
    .await?;
    if !stopped {
        return Err(Error::BadResponse);
    }
    finish.usage = (usage != Usage::default()).then_some(usage);
    Ok(finish)
}
