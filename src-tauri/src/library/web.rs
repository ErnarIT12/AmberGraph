//! Fetching a web page for import: public http(s) addresses only, small, text only.
use super::{Error, Result};
use futures_util::StreamExt;
use reqwest::{header, redirect::Policy, Client, Response, Url};
use std::{
    io::Write,
    net::{IpAddr, SocketAddr},
    time::Duration,
};

const TIMEOUT: Duration = Duration::from_secs(20);
/// Longest silence of a server, while connecting or between two reads.
pub(super) const IDLE: Duration = Duration::from_secs(30);
const MAX_BYTES: usize = 5 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;

pub(super) struct Page {
    /// Where the redirects ended.
    pub url: Url,
    pub bytes: Vec<u8>,
    pub charset: Option<String>,
    pub plain: bool,
}

/// Only globally routable addresses pass. IPv6 forms that carry an IPv4 address (mapped,
/// compatible, NAT64, 6to4) are judged by that address; Teredo and local NAT64 are refused.
pub(super) fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            !(o[0] == 0 // 0.0.0.0/8
                || o[0] == 10
                || (o[0] == 100 && o[1] & 0xc0 == 64) // 100.64.0.0/10, carrier-grade NAT
                || o[0] == 127
                || (o[0] == 169 && o[1] == 254)
                || (o[0] == 172 && o[1] & 0xf0 == 16)
                || (o[0] == 192 && o[1] == 0 && o[2] == 0) // 192.0.0.0/24
                || (o[0] == 192 && o[1] == 168)
                || (o[0] == 198 && o[1] & 0xfe == 18) // 198.18.0.0/15
                || o[0] >= 224) // multicast, reserved and broadcast
        }
        IpAddr::V6(v6) => {
            let s = v6.segments();
            let embedded = |a: u16, b: u16| {
                std::net::Ipv4Addr::from([(a >> 8) as u8, a as u8, (b >> 8) as u8, b as u8])
            };
            if let Some(v4) = v6.to_ipv4() {
                return is_public(v4.into()); // ::ffff:a.b.c.d and ::a.b.c.d
            }
            if s[..2] == [0x64, 0xff9b] && s[2..6] == [0; 4] {
                return is_public(embedded(s[6], s[7]).into()); // NAT64
            }
            if s[0] == 0x2002 {
                return is_public(embedded(s[1], s[2]).into()); // 6to4
            }
            !(v6.is_unspecified()
                || v6.is_loopback()
                || v6.is_multicast()
                || (s[0] == 0x64 && s[1] == 0xff9b) // 64:ff9b:1::/48 and the rest of 64:ff9b::/32
                || (s[0] == 0x2001 && s[1] == 0) // Teredo
                || s[0] & 0xfe00 == 0xfc00 // fc00::/7
                || s[0] & 0xffc0 == 0xfe80 // fe80::/10
                || s[0] & 0xffc0 == 0xfec0) // fec0::/10, site-local
        }
    }
}

/// An http(s) URL with a host and no credentials; IP literals and `localhost` must be public.
pub(super) fn parse_url(raw: &str, public_only: bool) -> Result<Url> {
    let url = Url::parse(raw.trim()).map_err(|_| Error::InvalidUrl)?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(Error::InvalidUrl);
    }
    let allowed = match (literal(&url), url.domain()) {
        (Some(ip), _) => !public_only || is_public(ip),
        (None, Some(name)) => {
            let name = name.trim_end_matches('.').to_ascii_lowercase();
            !public_only || (name != "localhost" && !name.ends_with(".localhost"))
        }
        (None, None) => false,
    };
    if allowed {
        Ok(url)
    } else {
        Err(Error::InvalidUrl)
    }
}

fn literal(url: &Url) -> Option<IpAddr> {
    url.host_str()?.trim_matches(['[', ']']).parse().ok()
}

/// Resolves a host name once so the connection can be pinned to what was checked.
async fn resolve(url: &Url, public_only: bool) -> Result<Vec<SocketAddr>> {
    let Some(name) = url.domain() else {
        return Ok(Vec::new());
    };
    let port = url.port_or_known_default().ok_or(Error::InvalidUrl)?;
    let addrs: Vec<_> = tokio::net::lookup_host((name, port))
        .await
        .map_err(|_| Error::Fetch)?
        .collect();
    if addrs.is_empty() {
        return Err(Error::Fetch);
    }
    if public_only && !addrs.iter().all(|a| is_public(a.ip())) {
        return Err(Error::InvalidUrl);
    }
    Ok(addrs)
}

/// Where a redirect leads: checked like a first request, and never from https down to http.
fn next_hop(from: &Url, location: &str, public_only: bool) -> Result<Url> {
    let next = parse_url(
        from.join(location).map_err(|_| Error::Fetch)?.as_str(),
        public_only,
    )?;
    if from.scheme() == "https" && next.scheme() == "http" {
        return Err(Error::InvalidUrl);
    }
    Ok(next)
}

/// One client per hop, pinned to the addresses that were checked. A system proxy is never used:
/// it would resolve the host itself and bypass that check.
fn http_client(host: Option<&str>, addrs: &[SocketAddr], idle: Duration) -> Result<Client> {
    let mut client = Client::builder()
        .redirect(Policy::none())
        .no_proxy()
        .connect_timeout(idle)
        .read_timeout(idle);
    if let (Some(host), false) = (host, addrs.is_empty()) {
        client = client.resolve_to_addrs(host, addrs);
    }
    client.build().map_err(|_| Error::Fetch)
}

/// Downloads `raw`, following at most five redirects, each checked like the first request.
/// `public_only` is off only in tests, which talk to a local server.
pub(super) async fn fetch(raw: &str, public_only: bool) -> Result<Page> {
    fetch_with(
        raw,
        "text/html, text/plain;q=0.9",
        &["text/html", "text/plain"],
        None,
        public_only,
    )
    .await
}

/// `fetch` for other media types: `accept` is sent as is, `allowed_mimes` lists what may come
/// back, and `language` (letters and hyphens only) becomes `Accept-Language`. GET only, with
/// every guard of `fetch`.
pub(super) async fn fetch_with(
    raw: &str,
    accept: &str,
    allowed_mimes: &[&str],
    language: Option<&str>,
    public_only: bool,
) -> Result<Page> {
    if language
        .is_some_and(|l| l.is_empty() || !l.chars().all(|c| c.is_ascii_alphabetic() || c == '-'))
    {
        return Err(Error::Fetch);
    }
    let url = parse_url(raw, public_only)?;
    let mut headers = header::HeaderMap::new();
    let value = |v: &str| header::HeaderValue::from_str(v).map_err(|_| Error::Fetch);
    headers.insert(header::ACCEPT, value(accept)?);
    if let Some(language) = language {
        headers.insert(header::ACCEPT_LANGUAGE, value(language)?);
    }
    tokio::time::timeout(TIMEOUT, async {
        let (url, response) = follow(url, public_only, IDLE, &|_| true, &headers).await?;
        if !response.status().is_success() {
            return Err(Error::Fetch); // also too many redirects
        }
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        let (mime, params) = content_type.split_once(';').unwrap_or((&content_type, ""));
        let mime = mime.trim();
        if !allowed_mimes.contains(&mime) {
            return Err(Error::UnsupportedFormat);
        }
        let mime = mime.to_owned();
        let charset = params
            .split(';')
            .find_map(|p| p.trim().strip_prefix("charset="))
            .map(|c| c.trim_matches('"').to_owned());
        let mut bytes = Vec::new();
        save_body(response, &mut bytes, MAX_BYTES as u64, |_| ()).await?;
        Ok(Page {
            url,
            bytes,
            charset,
            plain: mime == "text/plain",
        })
    })
    .await
    .map_err(|_| Error::Fetch)?
}

/// GET with `headers`, following at most five redirects, each checked like the first request and
/// by `allow`. Returns where it ended and that response, whatever its status; a redirect that
/// cannot be followed is returned as it is. `Fetch` means no response came; a server may be
/// silent for `idle` at most, also while the body is read.
pub(super) async fn follow(
    mut url: Url,
    public_only: bool,
    idle: Duration,
    allow: &(dyn Fn(&Url) -> bool + Sync),
    headers: &header::HeaderMap,
) -> Result<(Url, Response)> {
    let mut hops = 0;
    loop {
        let addrs = resolve(&url, public_only).await?;
        let client = http_client(url.domain(), &addrs, idle)?;
        let response = client
            .get(url.clone())
            .headers(headers.clone())
            .send()
            .await
            .map_err(|_| Error::Fetch)?;
        let location = response
            .headers()
            .get(header::LOCATION)
            .and_then(|v| v.to_str().ok());
        match location {
            Some(location) if response.status().is_redirection() && hops < MAX_REDIRECTS => {
                url = next_hop(&url, location, public_only)?;
                if !allow(&url) {
                    return Err(Error::InvalidUrl);
                }
                hops += 1;
            }
            _ => return Ok((url, response)),
        }
    }
}

/// Writes the body to `out`, refusing more than `cap` bytes, declared or sent; `seen` gets every
/// piece once it is written. `Fetch` means the body broke off.
pub(super) async fn save_body(
    response: Response,
    out: &mut impl Write,
    cap: u64,
    mut seen: impl FnMut(&[u8]),
) -> Result<()> {
    if response.content_length().is_some_and(|n| n > cap) {
        return Err(Error::TooLarge);
    }
    let mut size = 0u64;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| Error::Fetch)?;
        size += chunk.len() as u64;
        if size > cap {
            return Err(Error::TooLarge);
        }
        out.write_all(&chunk)?;
        seen(&chunk);
    }
    Ok(())
}

/// Text of a page in the charset its header or `<meta>` names, UTF-8 when none does.
pub(super) fn decode(page: &Page) -> String {
    decode_bytes(&page.bytes, page.charset.as_deref())
}

/// Like `decode`, for bytes with an optional charset from outside the document.
pub(super) fn decode_bytes(bytes: &[u8], charset: Option<&str>) -> String {
    let head = &bytes[..bytes.len().min(2048)];
    let meta = String::from_utf8_lossy(head).to_ascii_lowercase();
    let sniffed = meta.split_once("charset=").map(|(_, rest)| {
        rest.trim_start_matches(['"', '\''])
            .split(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
            .next()
            .unwrap_or("")
            .to_owned()
    });
    let encoding = charset
        .map(str::to_owned)
        .or(sniffed)
        .and_then(|label| encoding_rs::Encoding::for_label(label.as_bytes()))
        .unwrap_or(encoding_rs::UTF_8);
    encoding.decode(bytes).0.into_owned()
}

#[cfg(test)]
pub(super) mod tests {
    use super::super::{index, notes::Outcome, search, tests::setup};
    use super::*;
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    /// Serves (path, status, headers, body) routes on 127.0.0.1; returns the base URL.
    pub(in crate::library) async fn serve(
        routes: Vec<(&'static str, u16, String, Vec<u8>)>,
    ) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    return;
                };
                let routes = routes.clone();
                tokio::spawn(async move {
                    let mut buf = vec![0u8; 8192];
                    let n = socket.read(&mut buf).await.unwrap_or(0);
                    let head = String::from_utf8_lossy(&buf[..n]).into_owned();
                    let path = head.split(' ').nth(1).unwrap_or("/").to_owned();
                    let (status, headers, body) = routes
                        .iter()
                        .find(|r| r.0 == path)
                        .map_or((404, String::new(), Vec::new()), |r| {
                            (r.1, r.2.clone(), r.3.clone())
                        });
                    let head = format!(
                        "HTTP/1.1 {status} X\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = socket.write_all(head.as_bytes()).await;
                    let _ = socket.write_all(&body).await;
                    let _ = socket.shutdown().await;
                });
            }
        });
        base
    }
    fn html(path: &'static str, body: &str) -> (&'static str, u16, String, Vec<u8>) {
        (
            path,
            200,
            "Content-Type: text/html; charset=utf-8\r\n".into(),
            body.as_bytes().to_vec(),
        )
    }
    pub(in crate::library) fn redirect(
        path: &'static str,
        to: &str,
    ) -> (&'static str, u16, String, Vec<u8>) {
        (path, 302, format!("Location: {to}\r\n"), Vec::new())
    }

    #[test]
    fn only_public_addresses_pass() {
        for ip in [
            "93.184.216.34",
            "8.8.8.8",
            "172.32.0.1",
            "2606:4700::1111",
            "::ffff:8.8.8.8",
            "2001:4860:4860::8888",
            "64:ff9b::808:808", // NAT64 of 8.8.8.8
            "2002:808:808::1",  // 6to4 of 8.8.8.8
            "172.15.255.255",
            "192.0.1.1",
            "198.17.255.255",
            "198.20.0.0",
            "223.255.255.255",
            "100.63.255.255",
            "100.128.0.1",
        ] {
            assert!(is_public(ip.parse().unwrap()), "{ip}");
        }
        for ip in [
            "127.0.0.1",
            "127.1.2.3",
            "10.0.0.1",
            "172.16.0.1",
            "172.31.255.255",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "::1",
            "::",
            "fc00::1",
            "fd12:3456::1",
            "fe80::1",
            "ff02::1",
            "::ffff:127.0.0.1",
            "::ffff:10.0.0.1",
            "::ffff:169.254.169.254",
            "::127.0.0.1", // IPv4-compatible
            "::10.0.0.1",
            "::192.168.0.1",
            "64:ff9b::7f00:1",                      // NAT64 of 127.0.0.1
            "64:ff9b::a00:1",                       // NAT64 of 10.0.0.1
            "64:ff9b::a9fe:a9fe",                   // NAT64 of 169.254.169.254
            "64:ff9b:1::1",                         // local-use NAT64
            "2002:7f00:1::1",                       // 6to4 of 127.0.0.1
            "2002:a00:1::1",                        // 6to4 of 10.0.0.1
            "2002:c0a8:101::1",                     // 6to4 of 192.168.1.1
            "2002:a9fe:a9fe::1",                    // 6to4 of 169.254.169.254
            "2001:0:4136:e378:8000:63bf:3fff:fdd2", // Teredo
            "fec0::1",
            "0.1.2.3",
            "0.255.255.255",
            "192.0.0.1",
            "192.0.0.255",
            "198.18.0.1",
            "198.19.255.255",
            "240.0.0.1",
            "255.255.255.254",
            "255.255.255.255",
        ] {
            assert!(!is_public(ip.parse().unwrap()), "{ip}");
        }
    }

    #[test]
    fn urls_are_validated() {
        for ok in [
            "https://example.com/a?b=1#c",
            " http://example.com:8080/x ",
            "http://93.184.216.34/",
            "http://[2606:4700::1111]/",
            "https://localhost.example.com/",
        ] {
            assert!(parse_url(ok, true).is_ok(), "{ok}");
        }
        for bad in [
            "",
            "example.com",
            "ftp://example.com/",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://user:pw@example.com/",
            "https://user@example.com/",
            "https://:password@example.org/",
            "http://localhost/",
            "http://LOCALHOST:3000/",
            "http://localhost./",
            "http://app.localhost/",
            "http://127.0.0.1/",
            "http://2130706433/",
            "http://0x7f.1/",
            "http://10.1.2.3/",
            "http://172.16.0.1/",
            "http://192.168.0.10/",
            "http://169.254.169.254/latest/meta-data",
            "http://[::1]/",
            "http://[fc00::1]/",
            "http://[::ffff:127.0.0.1]/",
            "http://[::127.0.0.1]/",
            "http://[64:ff9b::7f00:1]/",
            "http://[2002:7f00:1::1]/",
            "http://[fec0::1]/",
            "http://198.18.0.1/",
            "http://240.0.0.1/",
        ] {
            assert_eq!(parse_url(bad, true).err(), Some(Error::InvalidUrl), "{bad}");
        }
        assert!(parse_url("http://127.0.0.1:1/", false).is_ok());
    }

    #[test]
    fn redirects_never_downgrade_from_https() {
        let https = Url::parse("https://example.com/a/b").unwrap();
        let http = Url::parse("http://example.com/a/b").unwrap();
        let hop = |from: &Url, to: &str| next_hop(from, to, true).map(|u| u.to_string());
        assert_eq!(hop(&https, "http://example.com/x"), Err(Error::InvalidUrl));
        assert_eq!(
            hop(&https, "HTTP://other.example/x"),
            Err(Error::InvalidUrl)
        );
        assert_eq!(hop(&https, "/x").unwrap(), "https://example.com/x");
        assert_eq!(
            hop(&https, "https://other.example/").unwrap(),
            "https://other.example/"
        );
        assert_eq!(
            hop(&https, "//other.example/x").unwrap(),
            "https://other.example/x"
        );
        assert_eq!(
            hop(&http, "https://example.com/x").unwrap(),
            "https://example.com/x"
        );
        assert_eq!(
            hop(&http, "http://example.com/x").unwrap(),
            "http://example.com/x"
        );
        // The other checks still apply to every hop.
        assert_eq!(hop(&https, "https://127.0.0.1/"), Err(Error::InvalidUrl));
        assert_eq!(hop(&http, "file:///etc/passwd"), Err(Error::InvalidUrl));
    }

    #[tokio::test]
    async fn a_system_proxy_is_never_used() {
        let proxy = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy_url = format!("http://{}", proxy.local_addr().unwrap());
        let base = serve(vec![html("/", "<p>direct</p>")]).await;
        for name in ["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
            std::env::set_var(name, &proxy_url);
        }
        let client = http_client(None, &[], IDLE).unwrap();
        for name in ["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
            std::env::remove_var(name);
        }
        let body = client
            .get(&base)
            .send()
            .await
            .unwrap()
            .text()
            .await
            .unwrap();
        assert_eq!(body, "<p>direct</p>");
        let waiting = tokio::time::timeout(Duration::from_millis(100), proxy.accept()).await;
        assert!(waiting.is_err(), "the request went through the proxy");
    }

    #[tokio::test]
    async fn local_servers_are_refused_in_production_mode() {
        let base = serve(vec![html("/", "<p>hi</p>")]).await;
        assert_eq!(fetch(&base, true).await.err(), Some(Error::InvalidUrl));
    }

    #[tokio::test]
    async fn follows_redirects_and_checks_every_hop() {
        let big = vec![b'a'; MAX_BYTES + 1];
        let base = serve(vec![
            redirect("/a", "/b"),
            redirect("/b", "/page"),
            html("/page", "<title>T</title><p>text</p>"),
            redirect("/loop", "/loop"),
            redirect("/to-file", "file:///etc/passwd"),
            (
                "/json",
                200,
                "Content-Type: application/json\r\n".into(),
                b"{}".to_vec(),
            ),
            (
                "/plain",
                200,
                "Content-Type: text/plain; charset=\"utf-8\"\r\n".into(),
                b"hello".to_vec(),
            ),
            ("/big", 200, "Content-Type: text/html\r\n".into(), big),
            ("/gone", 410, String::new(), b"x".to_vec()),
        ])
        .await;
        let page = fetch(&format!("{base}/a"), false).await.unwrap();
        assert_eq!(page.url.path(), "/page");
        assert!(!page.plain);
        assert_eq!(page.charset.as_deref(), Some("utf-8"));
        let plain = fetch(&format!("{base}/plain"), false).await.unwrap();
        assert!(plain.plain);
        assert_eq!(plain.bytes, b"hello");
        let err = |path: &str| {
            let url = format!("{base}{path}");
            async move { fetch(&url, false).await.err() }
        };
        assert_eq!(err("/loop").await, Some(Error::Fetch));
        assert_eq!(err("/to-file").await, Some(Error::InvalidUrl));
        assert_eq!(err("/json").await, Some(Error::UnsupportedFormat));
        assert_eq!(err("/big").await, Some(Error::TooLarge));
        assert_eq!(err("/gone").await, Some(Error::Fetch));
        assert_eq!(err("/missing").await, Some(Error::Fetch));
        assert_eq!(
            fetch("http://127.0.0.1:1/", false).await.err(),
            Some(Error::Fetch)
        );
    }

    #[tokio::test]
    async fn fetch_with_widens_only_the_media_types_asked_for() {
        let json = |path| {
            (
                path,
                200,
                "Content-Type: application/json; charset=utf-8\r\n".into(),
                b"{}".to_vec(),
            )
        };
        let base = serve(vec![
            json("/j"),
            (
                "/x",
                200,
                "Content-Type: text/xml\r\n".into(),
                b"<a/>".to_vec(),
            ),
            html("/h", "<p>hi</p>"),
            redirect("/r", "http://127.0.0.1:1/j"),
        ])
        .await;
        let get = |path: &str, mimes: &'static [&'static str], lang| {
            let url = format!("{base}{path}");
            async move { fetch_with(&url, "*/*", mimes, lang, false).await }
        };
        let page = get("/j", &["application/json"], None).await.unwrap();
        assert_eq!((page.plain, page.bytes.as_slice()), (false, &b"{}"[..]));
        assert!(get("/x", &["text/xml"], None).await.is_ok());
        assert_eq!(
            get("/j", &["text/xml"], None).await.err(),
            Some(Error::UnsupportedFormat)
        );
        assert_eq!(
            get("/h", &["application/json"], None).await.err(),
            Some(Error::UnsupportedFormat)
        );
        assert_eq!(
            fetch(&format!("{base}/j"), false).await.err(),
            Some(Error::UnsupportedFormat)
        );
        assert_eq!(
            get("/j", &["application/json"], Some("en\r\nX: y"))
                .await
                .err(),
            Some(Error::Fetch)
        );
        assert!(get("/j", &["application/json"], Some("ru")).await.is_ok());
        // Guards still apply: production mode refuses a local server.
        let url = format!("{base}/j");
        assert_eq!(
            fetch_with(&url, "*/*", &["application/json"], None, true)
                .await
                .err(),
            Some(Error::InvalidUrl)
        );
    }

    #[tokio::test]
    async fn fetch_with_sends_accept_language() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = vec![0u8; 8192];
            let n = socket.read(&mut buf).await.unwrap();
            let head = String::from_utf8_lossy(&buf[..n]).to_ascii_lowercase();
            let body = if head.contains("accept-language: kk") {
                "yes"
            } else {
                "no"
            };
            let reply = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            socket.write_all(reply.as_bytes()).await.unwrap();
        });
        let page = fetch_with(&url, "text/plain", &["text/plain"], Some("kk"), false)
            .await
            .unwrap();
        assert_eq!(page.bytes, b"yes");
    }

    #[test]
    fn decodes_header_meta_and_default_charsets() {
        let ru = "<p>Привет, мир</p>";
        let (cp1251, _, _) = encoding_rs::WINDOWS_1251.encode(ru);
        let page = |bytes: Vec<u8>, charset: Option<&str>| Page {
            url: Url::parse("https://example.com/").unwrap(),
            bytes,
            charset: charset.map(str::to_owned),
            plain: false,
        };
        assert_eq!(decode(&page(cp1251.to_vec(), Some("windows-1251"))), ru);
        let mut meta = b"<meta charset=\"windows-1251\">".to_vec();
        meta.extend_from_slice(&cp1251);
        assert!(decode(&page(meta, None)).ends_with(ru));
        assert_eq!(decode(&page(ru.as_bytes().to_vec(), None)), ru);
        assert_eq!(decode(&page(ru.as_bytes().to_vec(), Some("nonsense"))), ru);
    }

    #[tokio::test]
    async fn import_saves_a_web_note_once() {
        let base = serve(vec![
            html(
                "/lesson",
                "<html><head><title>Фотосинтез | Школа</title></head><body><nav>menu</nav>\
                 <article><h1>Свет и хлорофилл</h1><p>Растения <a href=\"/x\">поглощают</a> свет.</p></article></body></html>",
            ),
            (
                "/notes.txt",
                200,
                "Content-Type: text/plain\r\n".into(),
                "plain words".into(),
            ),
            html("/empty", "<body><nav>only menu</nav></body>"),
        ])
        .await;
        let (_temp, lib) = setup();
        let url = format!("{base}/lesson");
        let page = fetch(&url, false).await.unwrap();
        let first = lib.import_url(&url, &page).unwrap();
        assert_eq!(first.path.to_str(), Some(url.as_str()));
        let Outcome::Imported { document_id } = first.outcome else {
            panic!("{:?}", first.outcome);
        };
        let again = lib.import_url(&url, &page).unwrap();
        assert!(
            matches!(again.outcome, Outcome::Existing { document_id: ref id } if *id == document_id)
        );

        let vault = lib.vault().unwrap();
        let db = lib.connection(&vault).unwrap();
        let docs = index::list(&db).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(
            (docs[0].title.as_str(), docs[0].kind.as_str()),
            ("Фотосинтез | Школа", "web")
        );
        assert_eq!(search::find(&db, "хлорофилл", 5).unwrap().len(), 1);
        let note = lib.read(document_id.parse().unwrap()).unwrap();
        assert!(note.contains(&format!("source_url: {url}")));
        assert!(note.contains("kind: web"));
        assert!(!note.contains("source_path"));
        assert!(note.contains("# Свет и хлорофилл\n\nРастения поглощают свет."));
        assert!(!note.contains("menu"));

        let txt = format!("{base}/notes.txt");
        let page = fetch(&txt, false).await.unwrap();
        assert!(matches!(
            lib.import_url(&txt, &page).unwrap().outcome,
            Outcome::Imported { .. }
        ));
        let empty = format!("{base}/empty");
        let page = fetch(&empty, false).await.unwrap();
        assert!(matches!(
            lib.import_url(&empty, &page).unwrap().outcome,
            Outcome::Failed {
                error: Error::NoText
            }
        ));
    }

    #[tokio::test]
    async fn imports_a_youtube_transcript_once() {
        use super::super::youtube;
        let player = |status: &str, tracks: &str| {
            format!(
                "<html><script>var ytInitialPlayerResponse = {{\"playabilityStatus\":{{\"status\":\"{status}\"}},\
                 \"videoDetails\":{{\"title\":\"Свет и тень\",\"author\":\"Канал\"}},\
                 \"captions\":{{\"playerCaptionsTracklistRenderer\":{{\"captionTracks\":[{tracks}]}}}}}};</script></html>"
            )
        };
        let track = |lang: &str, path: &str, kind: &str| {
            format!("{{\"baseUrl\":\"{path}\",\"languageCode\":\"{lang}\"{kind}}}")
        };
        let json = |path: &'static str, body: &str| {
            (
                path,
                200,
                "Content-Type: application/json; charset=UTF-8\r\n".into(),
                body.as_bytes().to_vec(),
            )
        };
        let manual = track("ru", "/api/timedtext?v=dQw4w9WgXcQ&lang=ru", "");
        let auto = track(
            "en",
            "/api/timedtext?v=dQw4w9WgXcQ&lang=en",
            ",\"kind\":\"asr\"",
        );
        let evil = track("ru", "https://evil.example/api/timedtext?v=x", "");
        let base = serve(vec![
            html("/watch?v=dQw4w9WgXcQ&hl=ru", &player("OK", &format!("{auto},{manual}"))),
            json(
                "/api/timedtext?v=dQw4w9WgXcQ&lang=ru&fmt=json3",
                r#"{"events":[{"tStartMs":1000,"segs":[{"utf8":"Лучи"},{"utf8":" падают"}]},{"tStartMs":75000,"segs":[{"utf8":"Тень"}]}]}"#,
            ),
            json("/api/timedtext?v=dQw4w9WgXcQ&lang=en&fmt=json3", "{\"events\":[]}"),
            html("/watch?v=aaaaaaaaaaa&hl=ru", &player("LOGIN_REQUIRED", &manual)),
            html("/watch?v=bbbbbbbbbbb&hl=ru", &player("OK", "")),
            html("/watch?v=ccccccccccc&hl=ru", &player("OK", &evil)),
            html("/watch?v=ddddddddddd&hl=ru", &player("OK", &auto.replace("dQw4w9WgXcQ", "ddddddddddd"))),
            json("/api/timedtext?v=ddddddddddd&lang=en&fmt=json3", "{\"events\":[]}"),
            html("/watch?v=ggggggggggg&hl=ru", &player("OK", &manual.replace("dQw4w9WgXcQ", "ggggggggggg"))),
            (
                "/api/timedtext?v=ggggggggggg&lang=ru&fmt=json3",
                200,
                String::new(),
                Vec::new(),
            ),
            html("/watch?v=eeeeeeeeeee&hl=ru", "<html>consent</html>"),
        ])
        .await;
        let get = |id: &'static str| {
            let base = base.clone();
            async move { youtube::fetch_transcript(id, "ru", &base, false).await }
        };
        for (id, error) in [
            ("aaaaaaaaaaa", Error::NoTranscript),
            ("bbbbbbbbbbb", Error::NoTranscript),
            ("ccccccccccc", Error::NoTranscript),
            ("ddddddddddd", Error::NoTranscript),
            ("ggggggggggg", Error::NoTranscript),
            ("eeeeeeeeeee", Error::Fetch),
            ("fffffffffff", Error::Fetch),
        ] {
            assert_eq!(get(id).await.err(), Some(error), "{id}");
        }
        let video = get("dQw4w9WgXcQ").await.unwrap();
        let (_temp, lib) = setup();
        let url = "https://youtu.be/dQw4w9WgXcQ";
        let first = lib.import_transcript(url, &video).unwrap();
        let Outcome::Imported { document_id } = first.outcome else {
            panic!("{:?}", first.outcome);
        };
        let again = lib.import_transcript(url, &video).unwrap();
        assert!(
            matches!(again.outcome, Outcome::Existing { .. }),
            "{:?}",
            again.outcome
        );
        assert!(
            matches!(again.outcome, Outcome::Existing { document_id: ref id } if *id == document_id)
        );
        let vault = lib.vault().unwrap();
        let db = lib.connection(&vault).unwrap();
        let docs = index::list(&db).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(
            (docs[0].title.as_str(), docs[0].kind.as_str()),
            ("Свет и тень", "youtube")
        );
        assert_eq!(search::find(&db, "лучи", 5).unwrap().len(), 1);
        let note = lib.read(document_id.parse().unwrap()).unwrap();
        assert!(note.contains("source_url: https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(note.contains("kind: youtube"));
        assert!(note.contains("---\nКанал\n\n## [00:01]"));
        assert!(!note.contains("# Свет и тень"));
        assert!(note.contains("## [00:01]\n\nЛучи падают\n\n## [01:15]\n\nТень"));
    }
}
