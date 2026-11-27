//! YouTube transcripts: the video id from a link, the unofficial watch-page and `timedtext`
//! data, and the Markdown note built from it. Fetching goes through `web::fetch_with`, so every network guard applies.
use super::{web, Error, Result};
use reqwest::Url;
use serde_json::Value;

/// Where captions may come from.
pub(super) const ORIGIN: &str = "https://www.youtube.com";
/// A new heading at least this often, and before a paragraph grows past `MAX_BLOCK_CHARS`.
const BLOCK_MS: u64 = 60_000;
const MAX_BLOCK_CHARS: usize = 1000;

pub(super) struct Track {
    pub lang: String,
    pub auto: bool,
    pub url: String,
}

pub(super) fn watch_url(id: &str) -> String {
    format!("https://www.youtube.com/watch?v={id}")
}

fn valid_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The video id of a youtube.com, m./music./www. or youtu.be link.
pub(super) fn video_id(raw: &str) -> Option<String> {
    let url = Url::parse(raw.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    let host = url.host_str()?.to_ascii_lowercase();
    let mut segments = url.path_segments()?;
    let first = segments.next().unwrap_or("");
    let id = match host.as_str() {
        "youtu.be" | "www.youtu.be" => first.to_owned(),
        "youtube.com" | "www.youtube.com" | "m.youtube.com" | "music.youtube.com" => match first {
            "watch" => url.query_pairs().find(|(k, _)| k == "v")?.1.into_owned(),
            "shorts" | "live" | "embed" => segments.next()?.to_owned(),
            _ => return None,
        },
        _ => return None,
    };
    valid_id(&id).then_some(id)
}

/// The JSON object assigned to `ytInitialPlayerResponse` in a watch page.
pub(super) fn player_response(html: &str) -> Option<Value> {
    let mut from = 0;
    while let Some(at) = html[from..].find("ytInitialPlayerResponse") {
        let after = from + at + "ytInitialPlayerResponse".len();
        from = after;
        let rest = html[after..].trim_start();
        let Some(rest) = rest.strip_prefix('=') else {
            continue;
        };
        let rest = rest.trim_start();
        if !rest.starts_with('{') {
            continue;
        }
        if let Some(end) = object_end(rest) {
            if let Ok(value) = serde_json::from_str(&rest[..end]) {
                return Some(value);
            }
        }
    }
    None
}

/// Length of the JSON object at the start of `s`: braces balanced outside strings.
fn object_end(s: &str) -> Option<usize> {
    let (mut depth, mut in_string, mut escaped) = (0usize, false, false);
    for (i, c) in s.char_indices() {
        if in_string {
            match (escaped, c) {
                (true, _) => escaped = false,
                (false, '\\') => escaped = true,
                (false, '"') => in_string = false,
                _ => {}
            }
            continue;
        }
        match c {
            '"' => in_string = true,
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
    }
    None
}

pub(super) struct Details {
    pub title: String,
    pub channel: String,
    pub playable: bool,
}

pub(super) fn details(player: &Value) -> Details {
    let text = |v: Option<&Value>| {
        v.and_then(Value::as_str)
            .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" "))
            .unwrap_or_default()
    };
    Details {
        title: text(player.pointer("/videoDetails/title")),
        channel: text(player.pointer("/videoDetails/author")),
        playable: player
            .pointer("/playabilityStatus/status")
            .and_then(Value::as_str)
            == Some("OK"),
    }
}

pub(super) fn tracks(player: &Value) -> Vec<Track> {
    let list = player
        .pointer("/captions/playerCaptionsTracklistRenderer/captionTracks")
        .and_then(Value::as_array);
    list.into_iter()
        .flatten()
        .filter_map(|t| {
            Some(Track {
                lang: t.get("languageCode")?.as_str()?.to_owned(),
                auto: t.get("kind").and_then(Value::as_str) == Some("asr"),
                url: t.get("baseUrl")?.as_str()?.to_owned(),
            })
        })
        .collect()
}

fn primary(lang: &str) -> String {
    lang.split(['-', '_'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
}

/// UI language first, then Russian, Kazakh and English; a manual track beats an automatic one
/// in the same language. Otherwise the first manual track, else the first automatic one.
pub(super) fn pick_track<'a>(tracks: &'a [Track], ui_lang: &str) -> Option<&'a Track> {
    let mut order = vec![primary(ui_lang)];
    for l in ["ru", "kk", "en"] {
        if !order.iter().any(|o| o == l) {
            order.push(l.to_owned());
        }
    }
    let find = |lang: Option<&str>, auto: bool| {
        tracks
            .iter()
            .find(|t| t.auto == auto && lang.is_none_or(|l| primary(&t.lang) == l))
    };
    order
        .iter()
        .find_map(|l| find(Some(l), false).or_else(|| find(Some(l), true)))
        .or_else(|| find(None, false))
        .or_else(|| find(None, true))
}

/// A caption address (absolute, or relative to `origin`) that stays on `origin` (scheme, host and port) and on `/api/timedtext`,
/// switched to the `json3` format.
pub(super) fn caption_url(raw: &str, origin: &Url) -> Option<Url> {
    let url = origin.join(raw).ok()?;
    if url.scheme() != origin.scheme()
        || url.host_str() != origin.host_str()
        || url.port_or_known_default() != origin.port_or_known_default()
        || url.path() != "/api/timedtext"
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    let kept: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(k, _)| k != "fmt")
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    let mut url = url;
    url.query_pairs_mut()
        .clear()
        .extend_pairs(kept)
        .append_pair("fmt", "json3");
    url.set_fragment(None);
    Some(url)
}

fn decode_entities(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let decoded = rest.find(';').filter(|&e| e <= 10).and_then(|e| {
            let name = &rest[1..e];
            let c = match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => ' ',
                _ => {
                    let num = name.strip_prefix('#')?;
                    let code = match num.strip_prefix(['x', 'X']) {
                        Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                        None => num.parse().ok()?,
                    };
                    char::from_u32(code)?
                }
            };
            Some((c, e + 1))
        });
        match decoded {
            Some((c, len)) => {
                out.push(c);
                rest = &rest[len..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// `(start in ms, text)` of every caption event in a `json3` document.
pub(super) fn parse_json3(json: &str) -> Vec<(u64, String)> {
    let Ok(doc) = serde_json::from_str::<Value>(json) else {
        return Vec::new();
    };
    doc.get("events")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|event| {
            let start = event.get("tStartMs")?.as_u64()?;
            let joined: String = event
                .get("segs")?
                .as_array()?
                .iter()
                .filter_map(|s| s.get("utf8")?.as_str())
                .collect();
            let text = decode_entities(&joined);
            (!text.trim().is_empty()).then_some((start, text))
        })
        .collect()
}

pub(super) fn timestamp(ms: u64) -> String {
    let s = ms / 1000;
    match s / 3600 {
        0 => format!("{:02}:{:02}", s / 60, s % 60),
        h => format!("{h}:{:02}:{:02}", s / 60 % 60, s % 60),
    }
}

/// The note: title, channel, source link, then a `## [MM:SS]` heading per minute or so.
pub(super) fn to_markdown(
    title: &str,
    channel: &str,
    url: &str,
    segments: &[(u64, String)],
) -> String {
    let mut out = format!("# {title}\n\n");
    if !channel.is_empty() {
        out.push_str(&format!("{channel}\n\n"));
    }
    out.push_str(&format!("{url}\n"));
    let mut block: Option<(u64, String)> = None;
    let flush = |out: &mut String, block: Option<(u64, String)>| {
        if let Some((start, text)) = block {
            let escaped = if text.starts_with('#') { "\\" } else { "" };
            out.push_str(&format!("\n## [{}]\n\n{escaped}{text}\n", timestamp(start)));
        }
    };
    for (start, raw) in segments {
        let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty() {
            continue;
        }
        match &mut block {
            Some((from, body))
                if start - (*from).min(*start) < BLOCK_MS
                    && body.chars().count() + text.chars().count() < MAX_BLOCK_CHARS =>
            {
                body.push(' ');
                body.push_str(&text);
            }
            _ => {
                flush(&mut out, block.take());
                block = Some((*start, text));
            }
        }
    }
    flush(&mut out, block);
    out
}

/// A video's transcript, ready to be saved.
pub(super) struct Transcript {
    pub id: String,
    pub title: String,
    pub markdown: String,
    /// The caption document as received: what duplicates are detected on.
    pub raw: Vec<u8>,
}

/// Watch page and captions of video `id` from `origin` (`ORIGIN` outside tests). A video that
/// cannot be played or has no usable captions is `NoTranscript`; a page without player data
/// (a consent screen, say) is `Fetch`.
pub(super) async fn fetch_transcript(
    id: &str,
    lang: &str,
    origin: &str,
    public_only: bool,
) -> Result<Transcript> {
    let origin_url = Url::parse(origin).map_err(|_| Error::InvalidUrl)?;
    let page = web::fetch_with(
        &format!("{origin}/watch?v={id}&hl={lang}"),
        "text/html",
        &["text/html"],
        Some(lang),
        public_only,
    )
    .await?;
    let player = player_response(&web::decode(&page)).ok_or(Error::Fetch)?;
    let info = details(&player);
    if !info.playable {
        return Err(Error::NoTranscript);
    }
    let tracks = tracks(&player);
    let track = pick_track(&tracks, lang).ok_or(Error::NoTranscript)?;
    let url = caption_url(&track.url, &origin_url).ok_or(Error::NoTranscript)?;
    let captions = web::fetch_with(
        url.as_str(),
        "application/json",
        &["application/json"],
        None,
        public_only,
    )
    .await?;
    let segments = parse_json3(&web::decode_bytes(
        &captions.bytes,
        captions.charset.as_deref(),
    ));
    if segments.is_empty() {
        return Err(Error::NoTranscript);
    }
    let title = if info.title.is_empty() {
        format!("YouTube {id}")
    } else {
        info.title
    };
    let markdown = to_markdown(&title, &info.channel, &watch_url(id), &segments);
    Ok(Transcript {
        id: id.to_owned(),
        title,
        markdown,
        raw: captions.bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "dQw4w9WgXcQ";

    #[test]
    fn video_ids_come_from_every_link_shape() {
        for url in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "http://youtube.com/watch?feature=x&v=dQw4w9WgXcQ&t=5s",
            "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://youtu.be/dQw4w9WgXcQ?t=3",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ",
            "https://www.youtube.com/live/dQw4w9WgXcQ?si=a",
            "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "  https://youtu.be/dQw4w9WgXcQ  ",
        ] {
            assert_eq!(video_id(url).as_deref(), Some(ID), "{url}");
        }
        for url in [
            "https://www.youtube.com/watch?v=short",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQx",
            "https://www.youtube.com/watch?v=dQw4w9WgX!Q",
            "https://www.youtube.com/playlist?list=dQw4w9WgXcQ",
            "https://www.youtube.com/@channel",
            "https://youtu.be/",
            "https://evil.com/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
            "ftp://youtu.be/dQw4w9WgXcQ",
            "not a url",
        ] {
            assert_eq!(video_id(url), None, "{url}");
        }
    }

    #[test]
    fn the_player_response_is_found_among_braces_and_strings() {
        let page = r#"<script>var a={x:1};var ytInitialPlayerResponse = {"videoDetails":{"title":"A } \" { B","author":"Ch"},"playabilityStatus":{"status":"OK"},"n":[{"k":"}"}]};var meta=document.getElementById("x");</script>"#;
        let player = player_response(page).unwrap();
        let d = details(&player);
        assert_eq!(
            (d.title.as_str(), d.channel.as_str(), d.playable),
            ("A } \" { B", "Ch", true)
        );
        assert!(player_response("<p>nothing</p>").is_none());
        assert!(player_response("ytInitialPlayerResponse = {\"a\":").is_none());
        assert!(player_response("ytInitialPlayerResponse = null;").is_none());
        let bad = r#"{"playabilityStatus":{"status":"LOGIN_REQUIRED"}}"#;
        assert!(!details(&serde_json::from_str(bad).unwrap()).playable);
    }

    fn track(lang: &str, auto: bool) -> Track {
        Track {
            lang: lang.into(),
            auto,
            url: format!("{lang}-{auto}"),
        }
    }
    fn picked(tracks: &[Track], ui: &str) -> Option<String> {
        pick_track(tracks, ui).map(|t| t.url.clone())
    }

    #[test]
    fn tracks_are_picked_by_language_then_kind() {
        let all = [
            track("en", false),
            track("ru", true),
            track("kk", false),
            track("de", false),
        ];
        assert_eq!(picked(&all, "kk").as_deref(), Some("kk-false"));
        assert_eq!(picked(&all, "ru-RU").as_deref(), Some("ru-true"));
        assert_eq!(picked(&all, "de").as_deref(), Some("de-false"));
        // The UI language wins over the fixed order.
        assert_eq!(
            picked(&[track("en", false), track("ru", false)], "en").as_deref(),
            Some("en-false")
        );
        assert_eq!(
            picked(&[track("en", false), track("ru", false)], "kk").as_deref(),
            Some("ru-false")
        );
        // Manual beats automatic within a language, wherever it is listed.
        assert_eq!(
            picked(&[track("en", true), track("en-US", false)], "en").as_deref(),
            Some("en-US-false")
        );
        // Nothing preferred: first manual, else first automatic.
        assert_eq!(
            picked(
                &[track("fr", true), track("de", false), track("es", false)],
                "en"
            )
            .as_deref(),
            Some("de-false")
        );
        assert_eq!(
            picked(&[track("fr", true), track("es", true)], "en").as_deref(),
            Some("fr-true")
        );
        assert_eq!(picked(&[], "en"), None);
    }

    #[test]
    fn tracks_are_read_from_the_player_response() {
        let player: Value = serde_json::from_str(
            r#"{"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[
            {"baseUrl":"https://www.youtube.com/api/timedtext?v=1","languageCode":"en","kind":"asr"},
            {"baseUrl":"u2","languageCode":"ru"},{"languageCode":"kk"}]}}}"#,
        )
        .unwrap();
        let t = tracks(&player);
        assert_eq!(t.len(), 2);
        assert!(t[0].auto && !t[1].auto);
        assert!(tracks(&Value::Null).is_empty());
    }

    #[test]
    fn caption_urls_stay_on_youtube_and_ask_for_json3() {
        let origin = Url::parse(ORIGIN).unwrap();
        let ok = caption_url(
            "https://www.youtube.com/api/timedtext?v=abc&lang=en&fmt=srv3&sig=a%20b#x",
            &origin,
        )
        .unwrap();
        assert_eq!(
            ok.as_str(),
            "https://www.youtube.com/api/timedtext?v=abc&lang=en&sig=a+b&fmt=json3"
        );
        let plain = caption_url("https://www.youtube.com/api/timedtext", &origin).unwrap();
        assert_eq!(plain.query(), Some("fmt=json3"));
        let relative = caption_url("/api/timedtext?v=a", &origin).unwrap();
        assert_eq!(
            relative.as_str(),
            "https://www.youtube.com/api/timedtext?v=a&fmt=json3"
        );
        for bad in [
            "http://www.youtube.com/api/timedtext?v=a",
            "https://youtube.com/api/timedtext?v=a",
            "https://www.youtube.com.evil.com/api/timedtext?v=a",
            "https://www.youtube.com:8443/api/timedtext?v=a",
            "https://user@www.youtube.com/api/timedtext?v=a",
            "https://www.youtube.com/other?v=a",
            "https://evil.com/api/timedtext",
            "//evil.com/api/timedtext?v=a",
        ] {
            assert!(caption_url(bad, &origin).is_none(), "{bad}");
        }
    }

    #[test]
    fn json3_events_become_segments() {
        let json = r#"{"events":[{"tStartMs":0,"dDurationMs":10},
            {"tStartMs":500,"segs":[{"utf8":"Tom &amp; "},{"utf8":"Jerry &#39;s &lt;3 &#x41; &bogus; &"}]},
            {"tStartMs":900,"segs":[{"utf8":"\n"}]},
            {"tStartMs":1500,"segs":[{"utf8":"  "},{"utf8":" \n"}]},
            {"tStartMs":2000,"segs":[{"utf8":"Привет"}]},{"segs":[{"utf8":"x"}]}]}"#;
        assert_eq!(
            parse_json3(json),
            vec![
                (500, "Tom & Jerry 's <3 A &bogus; &".to_owned()),
                (2000, "Привет".to_owned())
            ]
        );
        assert!(parse_json3("nope").is_empty());
        assert!(parse_json3("{}").is_empty());
    }

    #[test]
    fn timestamps_use_hours_from_one_hour() {
        assert_eq!(timestamp(0), "00:00");
        assert_eq!(timestamp(754_000), "12:34");
        assert_eq!(timestamp(3_599_999), "59:59");
        assert_eq!(timestamp(3_600_000), "1:00:00");
        assert_eq!(timestamp(37_325_000), "10:22:05");
    }

    #[test]
    fn the_note_has_a_heading_per_minute() {
        let segs = vec![
            (500, "Hello\n there".to_owned()),
            (30_000, "  world ".to_owned()),
            (61_000, "#hash".to_owned()),
            (3_700_000, "late".to_owned()),
        ];
        let md = to_markdown("T", "Chan", "https://www.youtube.com/watch?v=x", &segs);
        assert_eq!(
            md,
            "# T\n\nChan\n\nhttps://www.youtube.com/watch?v=x\n\n## [00:00]\n\nHello there world\n\n## [01:01]\n\n\\#hash\n\n## [1:01:40]\n\nlate\n"
        );
        assert!(to_markdown("T", "", "u", &segs[..1]).starts_with("# T\n\nu\n"));
    }

    #[test]
    fn long_blocks_split_under_the_chunk_limit() {
        let segs: Vec<(u64, String)> = (0..40).map(|i| (i * 1000, "word ".repeat(10))).collect();
        let md = to_markdown("T", "C", "u", &segs);
        let blocks: Vec<&str> = md.split("\n## [").skip(1).collect();
        assert!(blocks.len() > 1);
        assert!(blocks
            .iter()
            .all(|b| b.chars().count() < MAX_BLOCK_CHARS + 20));
        assert!(blocks[1].starts_with("00:"));
    }
}
