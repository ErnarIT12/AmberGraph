//! The textbook list, and downloads against a local server: nothing here touches the internet.
use super::notes::{Outcome, MAX_FILE_BYTES, MAX_TITLE_CHARS};
use super::tests::{setup, write};
use super::textbooks::*;
use super::web::{
    self,
    tests::{redirect, serve},
};
use super::*;
use crate::ent::blueprint::Subject;
use std::{
    collections::HashSet,
    fs::{self, OpenOptions},
    path::Path,
    time::{Duration, SystemTime},
};
use tempfile::{TempDir, TempPath};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::Notify,
};

const PDF: &[u8] = include_bytes!("../../tests/fixtures/tiny.pdf");

#[test]
fn the_list_is_well_formed() {
    let list = catalogue();
    let (mut ids, mut files) = (HashSet::new(), HashSet::new());
    assert!(!list.books.is_empty());
    for book in &list.books {
        let id = &book.id;
        assert!(ids.insert(id), "duplicate id {id}");
        assert!(files.insert(&book.file_url), "{id}: file listed twice");
        assert!(
            !id.is_empty()
                && id
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'),
            "{id}"
        );
        assert!((7..=11).contains(&book.grade), "{id}");
        let title = book.title.trim();
        assert!(
            !title.is_empty() && title == book.title && title.chars().count() <= MAX_TITLE_CHARS,
            "{id}"
        );
        assert!(!book.publisher.is_empty(), "{id}");
        assert!(book.year.is_none_or(|y| (2000..=2100).contains(&y)), "{id}");
        assert!(!book.subjects.is_empty(), "{id}: no ENT subject");
        let unique: HashSet<_> = book.subjects.iter().map(|s| format!("{s:?}")).collect();
        assert_eq!(unique.len(), book.subjects.len(), "{id}");
        assert!(
            book.size_bytes.is_none_or(|n| n > 0 && n <= MAX_FILE_BYTES),
            "{id}"
        );
        for raw in [&book.page_url, &book.file_url] {
            let url = web::parse_url(raw, true).unwrap();
            assert_eq!(url.scheme(), "https", "{id}");
            assert!(url.port().is_none(), "{id}");
            assert!(
                list.hosts
                    .iter()
                    .any(|h| Some(h.as_str()) == url.host_str()),
                "{id}: {raw}"
            );
        }
        let extension = format!(".{}", book.format.extension());
        assert!(book.file_url.ends_with(&extension), "{id}");
    }
    assert_eq!(list.hosts, ["mektep.kz", "www.armanpv.com"]);
}

#[test]
fn the_list_filters_by_subject_and_language() {
    let all = filter(None, None).len();
    let ru = filter(None, Some(Language::Ru));
    let kk = filter(None, Some(Language::Kk));
    assert_eq!(ru.len() + kk.len(), all);
    let physics = filter(Some(Subject::Physics), Some(Language::Kk));
    assert!(!physics.is_empty());
    assert!(physics
        .iter()
        .all(|b| b.language == Language::Kk && b.subjects.contains(&Subject::Physics)));
    assert!(filter(Some(Subject::ReadingLiteracy), None).is_empty());
}

fn book(url: String, format: Format) -> Textbook {
    Textbook {
        id: "test".into(),
        title: "Физика. Учебник. 8 класс".into(),
        grade: 8,
        language: Language::Ru,
        subjects: vec![Subject::Physics],
        publisher: "Test".into(),
        year: None,
        page_url: url.clone(),
        file_url: url,
        format,
        size_bytes: None,
    }
}

fn hosts() -> Vec<String> {
    vec!["127.0.0.1".into()]
}

fn rules(hosts: &[String], cap: u64) -> Rules<'_> {
    Rules {
        hosts,
        public_only: false,
        cap,
        idle: web::IDLE,
        total: Duration::from_secs(10),
    }
}

/// A partial file last written an hour ago, far beyond the test rules' overall limit.
fn old_partial(dir: &Path, name: &str) {
    let path = write(dir, name, b"half");
    let file = OpenOptions::new().write(true).open(path).unwrap();
    file.set_modified(SystemTime::now() - Duration::from_secs(3600))
        .unwrap();
}

fn leftovers(dir: &TempDir) -> usize {
    std::fs::read_dir(dir.path()).unwrap().count()
}

async fn get(url: String, format: Format, dir: &TempDir, cap: u64) -> Result<TempPath> {
    let hosts = hosts();
    fetch(
        &book(url, format),
        &rules(&hosts, cap),
        dir.path(),
        &Notify::new(),
        |_| (),
    )
    .await
    .map(|file| file.expect("not cancelled"))
}

fn file(path: &'static str, body: &[u8]) -> (&'static str, u16, String, Vec<u8>) {
    (path, 200, String::new(), body.to_vec())
}

/// Answers one request with `head` and `body`, then keeps the connection open for `linger`.
async fn answer(head: &'static str, body: Vec<u8>, linger: Duration) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/book.pdf", listener.local_addr().unwrap());
    tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = [0; 4096];
        let _ = socket.read(&mut request).await;
        let _ = socket
            .write_all(format!("HTTP/1.1 200 OK\r\n{head}\r\n\r\n").as_bytes())
            .await;
        let _ = socket.write_all(&body).await;
        let _ = socket.flush().await;
        tokio::time::sleep(linger).await;
    });
    url
}

#[tokio::test]
async fn a_download_reports_progress_and_its_file_goes_when_dropped() {
    let mut body = b"%PDF-1.7\n".to_vec();
    body.resize(3 << 20, b' ');
    let base = serve(vec![file("/big.pdf", &body)]).await;
    let dir = tempfile::tempdir().unwrap();
    // Left by an app that was killed mid-download.
    old_partial(dir.path(), "old.part");
    let hosts = hosts();
    let mut seen = Vec::new();
    let downloaded = fetch(
        &book(format!("{base}/big.pdf"), Format::Pdf),
        &rules(&hosts, MAX_FILE_BYTES),
        dir.path(),
        &Notify::new(),
        |p| seen.push(p),
    )
    .await
    .unwrap()
    .unwrap();
    let size = body.len() as u64;
    assert_eq!(
        seen.first(),
        Some(&Progress {
            done: 0,
            total: size
        })
    );
    assert_eq!(
        seen.last(),
        Some(&Progress {
            done: size,
            total: size
        })
    );
    assert!(seen.len() > 2 && seen.windows(2).all(|w| w[0].done <= w[1].done));
    assert_eq!(std::fs::read(&downloaded).unwrap(), body);
    assert_eq!(leftovers(&dir), 1);
    drop(downloaded);
    assert_eq!(leftovers(&dir), 0);
}

#[tokio::test]
async fn a_downloaded_book_is_imported_once_under_its_official_title() {
    let epub = super::office::tests::zip_of(&[
        (
            "META-INF/container.xml",
            r#"<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>"#,
        ),
        (
            "b.opf",
            r#"<package><metadata><title>untitled-1</title></metadata><manifest><item id="c" href="c.xhtml"/></manifest><spine><itemref idref="c"/></spine></package>"#,
        ),
        (
            "c.xhtml",
            "<html><body><p>Закон Паскаля о давлении.</p></body></html>",
        ),
    ]);
    for (path, format, bytes, kind) in [
        ("/b.pdf", Format::Pdf, PDF, "pdf"),
        ("/b.epub", Format::Epub, epub.as_slice(), "epub"),
    ] {
        let base = serve(vec![
            file("/b.pdf", PDF),
            file("/b.epub", &epub),
            redirect("/moved.pdf", "/b.pdf"),
        ])
        .await;
        let url = format!("{base}{path}");
        let dir = tempfile::tempdir().unwrap();
        let (temp, lib) = setup();
        let title = "Физика. Учебник. 8 класс";
        let vault = lib.vault().unwrap();
        let listed = book(url.clone(), format);
        let import = |file: TempPath| {
            let result = import(&lib, &vault, &listed, file).unwrap();
            assert_eq!(result.path.to_str(), Some(url.as_str()));
            result.outcome
        };
        let first = import(
            get(url.clone(), format, &dir, MAX_FILE_BYTES)
                .await
                .unwrap(),
        );
        let Outcome::Imported { document_id } = first else {
            panic!("{first:?}");
        };
        let again = import(
            get(url.clone(), format, &dir, MAX_FILE_BYTES)
                .await
                .unwrap(),
        );
        assert!(
            matches!(again, Outcome::Existing { document_id: ref id } if *id == document_id),
            "{again:?}"
        );
        // The same bytes picked as a local file are the same document.
        let local = write(temp.path(), &format!("copy.{kind}"), bytes);
        let outcome = lib.import(&[local]).unwrap().pop().unwrap().outcome;
        assert!(matches!(outcome, Outcome::Existing { .. }), "{outcome:?}");
        let note = lib.read(document_id.parse().unwrap()).unwrap();
        assert!(note.contains(&format!("title: {title}")), "{note}");
        assert!(note.contains(&format!("source_url: {url}")), "{note}");
        assert!(note.contains(&format!("kind: {kind}")), "{note}");
        assert!(!note.contains("source_path") && !note.contains("untitled-1"));
        assert_eq!(leftovers(&dir), 0);
        let moved = get(format!("{base}/moved.pdf"), format, &dir, MAX_FILE_BYTES).await;
        assert_eq!(moved.is_ok(), format == Format::Pdf);
    }
}

#[tokio::test]
async fn failures_are_typed_and_leave_nothing_behind() {
    // `localhost` reaches the same server but is not a listed host.
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    drop(listener);
    let base = serve(vec![
        redirect("/away", "http://localhost:1/book.pdf"),
        redirect("/loop", "/loop"),
        redirect("/to-file", "file:///etc/passwd"),
        file("/page", b"<html>Not found</html>"),
        file("/short", b"%P"),
        file("/big", &[b'a'; 101]),
        ("/gone", 410, String::new(), Vec::new()),
        ("/broken", 500, String::new(), Vec::new()),
    ])
    .await;
    let dir = tempfile::tempdir().unwrap();
    for (url, error) in [
        (format!("{base}/away"), Error::InvalidUrl),
        (format!("{base}/to-file"), Error::InvalidUrl),
        (format!("{base}/loop"), Error::BadStatus),
        (format!("{base}/page"), Error::WrongFormat),
        (format!("{base}/short"), Error::WrongFormat),
        (format!("{base}/big"), Error::TooLarge),
        (format!("{base}/missing"), Error::DeadLink),
        (format!("{base}/gone"), Error::DeadLink),
        (format!("{base}/broken"), Error::BadStatus),
        (format!("http://127.0.0.1:{port}/b.pdf"), Error::Unreachable),
        ("http://localhost:1/b.pdf".into(), Error::InvalidUrl),
    ] {
        let result = get(url.clone(), Format::Pdf, &dir, 100).await;
        assert_eq!(result.err(), Some(error), "{url}");
        assert_eq!(leftovers(&dir), 0, "{url}");
    }
}

#[tokio::test]
async fn an_undeclared_length_is_capped_and_a_broken_body_is_unreachable() {
    let dir = tempfile::tempdir().unwrap();
    for (head, body, error) in [
        ("Connection: close", &b"%PDF-too long"[..], Error::TooLarge),
        ("Content-Length: 8", &b"%PDF-"[..], Error::Unreachable),
    ] {
        let url = answer(head, body.to_vec(), Duration::ZERO).await;
        let result = get(url, Format::Pdf, &dir, 8).await;
        assert_eq!(result.err(), Some(error), "{head}");
        assert_eq!(leftovers(&dir), 0, "{head}");
    }
}

#[tokio::test]
async fn a_server_that_never_finishes_hits_the_overall_deadline() {
    let url = answer(
        "Content-Length: 100",
        b"%PDF-".to_vec(),
        Duration::from_secs(5),
    )
    .await;
    let dir = tempfile::tempdir().unwrap();
    let hosts = hosts();
    let mut rules = rules(&hosts, 100);
    rules.total = Duration::from_millis(300);
    let result = fetch(
        &book(url, Format::Pdf),
        &rules,
        dir.path(),
        &Notify::new(),
        |_| (),
    )
    .await;
    assert_eq!(result.err(), Some(Error::Unreachable));
    assert_eq!(leftovers(&dir), 0);
}

#[tokio::test]
async fn cancel_in_the_middle_ends_the_download_and_removes_the_file() {
    static SLOT: Slot = std::sync::Mutex::new(None);
    let mut body = b"%PDF-".to_vec();
    body.resize(2 << 20, b' ');
    let url = answer("Content-Length: 4194304", body, Duration::from_secs(5)).await;
    let dir = tempfile::tempdir().unwrap();
    let hosts = hosts();
    let claim = Claim::new(&SLOT).unwrap();
    assert_eq!(Claim::new(&SLOT).err(), Some(Error::Busy));
    let mut received = 0;
    let result = tokio::time::timeout(
        Duration::from_secs(4),
        fetch(
            &book(url, Format::Pdf),
            &rules(&hosts, MAX_FILE_BYTES),
            dir.path(),
            &claim.cancel,
            |p| {
                received = p.done;
                if p.done > 0 {
                    cancel(&SLOT);
                }
            },
        ),
    )
    .await
    .expect("cancel must not wait for the server");
    assert!(matches!(result, Ok(None)));
    assert!(received > 0 && received < 4 << 20);
    assert_eq!(leftovers(&dir), 0);
    drop(claim);
}

#[tokio::test]
async fn cancel_is_kept_from_the_claim_on_and_dropped_when_nothing_runs() {
    static SLOT: Slot = std::sync::Mutex::new(None);
    cancel(&SLOT);
    let first = Claim::new(&SLOT).unwrap();
    let idle = tokio::time::timeout(Duration::from_millis(50), first.cancel.notified()).await;
    assert!(idle.is_err(), "a cancel before the claim must not stop it");
    cancel(&SLOT);
    let dir = tempfile::tempdir().unwrap();
    let hosts = hosts();
    // Asked before the download began: no request is made.
    let result = fetch(
        &book("http://127.0.0.1:1/b.pdf".into(), Format::Pdf),
        &rules(&hosts, 100),
        dir.path(),
        &first.cancel,
        |_| (),
    )
    .await;
    assert!(matches!(result, Ok(None)));
    drop(first);
    // A cancel that nobody heard goes with its claim.
    let unheard = Claim::new(&SLOT).unwrap();
    cancel(&SLOT);
    drop(unheard);
    let next = Claim::new(&SLOT).unwrap();
    let idle = tokio::time::timeout(Duration::from_millis(50), next.cancel.notified()).await;
    assert!(idle.is_err(), "an old cancel must not stop the next import");
}

#[tokio::test]
async fn production_rules_refuse_plain_http_local_addresses_and_unlisted_hosts() {
    let dir = tempfile::tempdir().unwrap();
    let hosts = vec!["127.0.0.1".into(), "mektep.kz".into()];
    let mut rules = rules(&hosts, 100);
    rules.public_only = true;
    for url in [
        "http://mektep.kz/b.pdf",
        "https://127.0.0.1/b.pdf",
        "https://example.com/b.pdf",
        "https://mektep.kz:8443/b.pdf",
    ] {
        let book = book(url.into(), Format::Pdf);
        let result = fetch(&book, &rules, dir.path(), &Notify::new(), |_| ()).await;
        assert_eq!(result.err(), Some(Error::InvalidUrl), "{url}");
    }
    // The same rule judges every redirect target; the default port is no explicit one.
    let allows = |url: &str| rules.allows(&url.parse().unwrap());
    assert!(!allows("https://mektep.kz:8443/b.pdf"));
    assert!(allows("https://mektep.kz:443/b.pdf"));
}

#[tokio::test]
async fn a_redirect_is_followed_under_the_same_public_only_rule() {
    // The first address skips the first check, so only following it can refuse the next one.
    // The https target passes `Rules::allows`: it is refused for being a local address.
    let base = serve(vec![
        redirect("/local", "https://127.0.0.1/b.pdf"),
        redirect("/plain", "http://127.0.0.1:1/b.pdf"),
    ])
    .await;
    let hosts = hosts();
    let mut rules = rules(&hosts, 100);
    rules.public_only = true;
    for path in ["/local", "/plain"] {
        let url = format!("{base}{path}").parse().unwrap();
        let result = request(url, &rules).await;
        assert_eq!(result.err(), Some(Error::InvalidUrl), "{path}");
    }
}

#[tokio::test]
async fn a_server_that_goes_silent_is_unreachable_after_the_idle_limit() {
    let url = answer(
        "Content-Length: 100",
        b"%PDF-".to_vec(),
        Duration::from_secs(8),
    )
    .await;
    let dir = tempfile::tempdir().unwrap();
    let hosts = hosts();
    let mut rules = rules(&hosts, 100);
    rules.idle = Duration::from_millis(200);
    let book = book(url, Format::Pdf);
    let cancel = Notify::new();
    let download = fetch(&book, &rules, dir.path(), &cancel, |_| ());
    // Well before the server hangs up and before the overall limit.
    let result = tokio::time::timeout(Duration::from_secs(4), download)
        .await
        .expect("the idle limit did not end the download");
    assert_eq!(result.err(), Some(Error::Unreachable));
    assert_eq!(leftovers(&dir), 0);
}

#[tokio::test]
async fn another_window_keeps_its_fresh_partial_file() {
    let base = serve(vec![file("/b.pdf", PDF)]).await;
    let dir = tempfile::tempdir().unwrap();
    write(dir.path(), "theirs.part", b"half");
    old_partial(dir.path(), "dead.part");
    old_partial(dir.path(), "old.txt");
    // Held open, as another process would while writing it.
    let _open = OpenOptions::new()
        .append(true)
        .open(dir.path().join("theirs.part"))
        .unwrap();
    // Cannot be removed as a file; the download goes on.
    fs::create_dir(dir.path().join("folder.part")).unwrap();
    drop(
        get(format!("{base}/b.pdf"), Format::Pdf, &dir, MAX_FILE_BYTES)
            .await
            .unwrap(),
    );
    let mut left: Vec<_> = fs::read_dir(dir.path())
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    left.sort();
    assert_eq!(left, ["folder.part", "old.txt", "theirs.part"]);
}

#[tokio::test]
async fn a_linked_download_folder_is_refused_and_its_target_untouched() {
    let base = serve(vec![file("/b.pdf", PDF)]).await;
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap();
    let target = root.join("elsewhere");
    fs::create_dir(&target).unwrap();
    old_partial(&target, "keep.part");
    let link = root.join("textbooks");
    crate::mdfile::link_dir(&target, &link);
    let hosts = hosts();
    let result = fetch(
        &book(format!("{base}/b.pdf"), Format::Pdf),
        &rules(&hosts, MAX_FILE_BYTES),
        &link,
        &Notify::new(),
        |_| (),
    )
    .await;
    assert_eq!(result.err(), Some(Error::InvalidPath));
    assert_eq!(fs::read_dir(&target).unwrap().count(), 1);
    // A missing folder, also under a missing parent, is created.
    let fresh = root.join("cache").join("textbooks");
    let downloaded = fetch(
        &book(format!("{base}/b.pdf"), Format::Pdf),
        &rules(&hosts, MAX_FILE_BYTES),
        &fresh,
        &Notify::new(),
        |_| (),
    )
    .await;
    assert!(matches!(downloaded, Ok(Some(_))));
}

fn notes_in(vault: &Path) -> usize {
    fs::read_dir(vault.join("Sources")).map_or(0, |notes| notes.count())
}

#[tokio::test]
async fn a_book_is_not_saved_into_a_vault_chosen_during_the_download() {
    let base = serve(vec![file("/b.pdf", PDF)]).await;
    let url = format!("{base}/b.pdf");
    let dir = tempfile::tempdir().unwrap();
    let (_temp, lib) = setup();
    // Creates the config folder, as taking the library lock does in the app.
    drop(lib.lock().unwrap());
    let before = lib.vault().unwrap();
    let downloaded = get(url.clone(), Format::Pdf, &dir, MAX_FILE_BYTES)
        .await
        .unwrap();
    let other = tempfile::tempdir().unwrap();
    let chosen = lib.set(other.path()).unwrap();
    let result = import(&lib, &before, &book(url, Format::Pdf), downloaded);
    assert_eq!(result.err(), Some(Error::VaultChanged));
    assert_eq!((notes_in(&before), notes_in(&chosen)), (0, 0));
    assert_eq!(leftovers(&dir), 0);
}

#[tokio::test]
async fn a_file_that_cannot_be_parsed_fails_and_is_removed() {
    let base = serve(vec![
        file("/b.pdf", b"%PDF-1.7 nothing else"),
        file("/b.epub", b"PK\x03\x04 nothing else"),
    ])
    .await;
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    for (path, format) in [("/b.pdf", Format::Pdf), ("/b.epub", Format::Epub)] {
        let url = format!("{base}{path}");
        let dir = tempfile::tempdir().unwrap();
        let downloaded = get(url.clone(), format, &dir, MAX_FILE_BYTES)
            .await
            .unwrap();
        assert_eq!(leftovers(&dir), 1);
        let result = import(&lib, &vault, &book(url, format), downloaded).unwrap();
        assert!(
            matches!(result.outcome, Outcome::Failed { .. }),
            "{path}: {:?}",
            result.outcome
        );
        assert_eq!((notes_in(&vault), leftovers(&dir)), (0, 0), "{path}");
    }
}

#[test]
fn only_a_listed_id_names_a_book() {
    let listed = &catalogue().books[0];
    assert_eq!(find(&listed.id).unwrap().file_url, listed.file_url);
    for id in ["", "mektep-nothing", "https://mektep.kz/b.epub"] {
        assert_eq!(find(id).err(), Some(Error::NotFound), "{id}");
    }
}
