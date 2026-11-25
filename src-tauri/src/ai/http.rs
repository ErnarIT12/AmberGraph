use super::{sse, Error, Result};
use futures_util::StreamExt;
use reqwest::{Client, Response, StatusCode};
use std::time::Duration;

pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// A stream is cut when no bytes arrive for this long.
pub const IDLE_TIMEOUT: Duration = Duration::from_secs(120);
/// Whole-request limit for short calls (model lists, connection tests).
pub const SHORT_TIMEOUT: Duration = Duration::from_secs(30);

/// Redirects are off so a key header can never follow a redirect to another host.
pub fn client(use_proxy: bool) -> Client {
    let builder = Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none());
    let builder = if use_proxy {
        builder
    } else {
        builder.no_proxy()
    };
    builder.build().expect("static HTTP client configuration")
}

pub fn post_json(client: &Client, url: &str, body: &serde_json::Value) -> reqwest::RequestBuilder {
    client
        .post(url)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .body(body.to_string())
}

pub fn status_error(status: StatusCode) -> Error {
    match status.as_u16() {
        401 | 403 => Error::InvalidKey,
        402 => Error::Billing,
        404 => Error::ModelNotFound,
        429 => Error::RateLimited,
        400 | 405 | 409 | 413 | 415 | 422 => Error::BadRequest,
        500..=599 => Error::ProviderUnavailable,
        _ => Error::BadResponse,
    }
}

pub fn transport_error(error: &reqwest::Error) -> Error {
    if error.is_timeout() {
        Error::Timeout
    } else if error.is_connect() || error.is_request() || error.is_body() {
        Error::Offline
    } else {
        Error::BadResponse
    }
}

/// Passes a successful response through; everything else becomes a typed error.
pub fn check(response: Response) -> Result<Response> {
    let status = response.status();
    if status.is_success() {
        Ok(response)
    } else {
        Err(status_error(status))
    }
}

pub enum Flow {
    Continue,
    Stop,
}

/// Feeds a streaming response through the SSE parser. A stall longer than `idle` is a timeout.
/// Ends at EOF or when `on_event` asks to stop; the caller decides whether EOF was complete.
pub async fn for_each_event(
    response: Response,
    idle: Duration,
    mut on_event: impl FnMut(sse::Event) -> Result<Flow>,
) -> Result<()> {
    let mut stream = response.bytes_stream();
    let mut parser = sse::Parser::default();
    loop {
        let chunk = match tokio::time::timeout(idle, stream.next()).await {
            Err(_) => return Err(Error::Timeout),
            Ok(None) => return Ok(()),
            Ok(Some(Err(e))) => return Err(transport_error(&e)),
            Ok(Some(Ok(chunk))) => chunk,
        };
        for event in parser.push(&chunk) {
            if matches!(on_event(event)?, Flow::Stop) {
                return Ok(());
            }
        }
    }
}
