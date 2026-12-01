use super::{sse, Error, Result};
use futures_util::StreamExt;
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    time::Duration,
};

pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Whole-request limit for short calls (model lists, connection tests).
pub const SHORT_TIMEOUT: Duration = Duration::from_secs(30);
/// The most `list_models` reads; a longer body is not a real model list.
pub const MAX_LIST_BYTES: usize = 4 * 1024 * 1024;

/// How long a chat may wait for the server before it fails with `timeout`.
#[derive(Clone, Copy, Debug)]
pub struct Timeouts {
    /// For the response headers.
    pub headers: Duration,
    /// Between two chunks of the stream, the wait for the first one included.
    pub idle: Duration,
}

/// Generous, so that a local model on a CPU is not cut off. Before the headers a server may load
/// gigabytes of weights and read the whole prompt, so they get ten minutes, which is also what
/// the OpenAI and Anthropic SDKs allow. A server that sends the headers first does that work
/// inside the stream, so a silence there may last five minutes; once tokens flow, even a slow
/// CPU sends one every few seconds.
pub const CHAT_TIMEOUTS: Timeouts = Timeouts {
    headers: Duration::from_secs(10 * 60),
    idle: Duration::from_secs(5 * 60),
};

/// Where the local client sends `localhost`, whatever the system resolver or hosts file says.
/// Port 0 keeps the URL's port, or the scheme's default.
const LOOPBACK: [SocketAddr; 2] = [
    SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 0),
    SocketAddr::new(IpAddr::V6(Ipv6Addr::LOCALHOST), 0),
];

/// The client for cloud providers (`cloud`: system proxy, https only, as it carries API keys)
/// or for local servers (no proxy, `localhost` pinned to this computer). Redirects are off so
/// a key header can never follow a redirect to another host.
pub fn client(cloud: bool) -> Client {
    let builder = Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none());
    let builder = if cloud {
        builder.https_only(true)
    } else {
        builder.no_proxy().resolve_to_addrs("localhost", &LOOPBACK)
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

/// Reads a model list's body, refusing one longer than `MAX_LIST_BYTES`.
pub async fn read_list(response: Response) -> Result<Vec<u8>> {
    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| transport_error(&e))?;
        if body.len() + chunk.len() > MAX_LIST_BYTES {
            return Err(Error::BadResponse);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

/// Sends a chat request, waiting at most `timeout` for the response headers, and checks the
/// status. `for_each_event` reads the body.
pub async fn send(request: RequestBuilder, timeout: Duration) -> Result<Response> {
    let response = tokio::time::timeout(timeout, request.send())
        .await
        .map_err(|_| Error::Timeout)?
        .map_err(|e| transport_error(&e))?;
    check(response)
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
            Ok(None) => break,
            Ok(Some(Err(e))) => return Err(transport_error(&e)),
            Ok(Some(Ok(chunk))) => chunk,
        };
        for event in parser.push(&chunk)? {
            if matches!(on_event(event)?, Flow::Stop) {
                return Ok(());
            }
        }
    }
    // A last event without its blank line still counts. If it does not even parse, it was cut
    // off, and the caller's completeness check decides, as for a stream cut between events.
    match parser.finish().map(on_event) {
        Some(Err(error)) if error != Error::BadResponse => Err(error),
        _ => Ok(()),
    }
}
