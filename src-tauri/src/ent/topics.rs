//! Official ENT topic lists per subject.
//!
//! The JSON files in `topics/` are extracted from the НЦТ 2026 subject specifications
//! published at testcenter.kz (each file's `source` is its PDF; bilingual subjects also
//! carry `source_kk`, the Kazakh PDF). Headings appear only in the language the
//! specification prints; nothing is translated or invented. Kazakh and Russian language
//! and literature also have a `.second.json` list for schools whose language of
//! instruction is not the subject's language.
use super::{blueprint::Subject, model};
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Medium {
    #[default]
    Native,
    Second,
}

/// UI languages a title can be requested in.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lang {
    En,
    Ru,
    Kk,
}

/// The titles of an item are in the item's language.
impl From<model::Lang> for Lang {
    fn from(lang: model::Lang) -> Self {
        match lang {
            model::Lang::Ru => Self::Ru,
            model::Lang::Kk => Self::Kk,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TopicList {
    pub subject: Subject,
    #[serde(default)]
    pub medium: Medium,
    pub source: String,
    /// The Kazakh-language specification PDF, when the list is bilingual.
    pub source_kk: Option<String>,
    pub edition: String,
    pub sections: Vec<Section>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Section {
    pub title_ru: Option<String>,
    pub title_kk: Option<String>,
    pub title_en: Option<String>,
    pub topics: Vec<Topic>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Topic {
    pub id: String,
    pub title_ru: Option<String>,
    pub title_kk: Option<String>,
    pub title_en: Option<String>,
    pub grades: Vec<u8>,
    pub share: Option<f32>,
}

macro_rules! files {
    ($($name:literal),* $(,)?) => {
        &[$(include_str!(concat!("topics/", $name, ".json"))),*]
    };
}

const FILES: &[&str] = files![
    "biology",
    "chemistry",
    "foreign_language_english",
    "foreign_language_french",
    "foreign_language_german",
    "fundamentals_of_law",
    "geography",
    "history_of_kazakhstan",
    "informatics",
    "kazakh_language",
    "kazakh_language.second",
    "kazakh_literature",
    "kazakh_literature.second",
    "mathematical_literacy",
    "mathematics",
    "physics",
    "reading_literacy",
    "russian_language",
    "russian_language.second",
    "russian_literature",
    "russian_literature.second",
    "world_history",
];

/// Parses every list that is valid and skips the rest; tests assert none is skipped.
fn parse_all(raw: &[&str]) -> Vec<TopicList> {
    raw.iter()
        .filter_map(|text| serde_json::from_str(text).ok())
        .collect()
}

fn lists() -> &'static [TopicList] {
    static LISTS: OnceLock<Vec<TopicList>> = OnceLock::new();
    LISTS.get_or_init(|| parse_all(FILES))
}

/// The topic list for `subject`; `Medium::Second` falls back to the native list when the
/// subject has no second-language variant.
pub fn topic_list(subject: Subject, medium: Medium) -> Option<&'static TopicList> {
    let find = |m| {
        lists()
            .iter()
            .find(|l| l.subject == subject && l.medium == m)
    };
    match medium {
        Medium::Native => find(Medium::Native),
        Medium::Second => find(Medium::Second).or_else(|| find(Medium::Native)),
    }
}

/// A non-blank title in `lang`, falling back through the other languages: English tries
/// ru then kk; Russian and Kazakh try each other, then English.
pub fn localized_title<'a>(
    ru: Option<&'a str>,
    kk: Option<&'a str>,
    en: Option<&'a str>,
    lang: Lang,
) -> Option<&'a str> {
    let order = match lang {
        Lang::En => [en, ru, kk],
        Lang::Ru => [ru, kk, en],
        Lang::Kk => [kk, ru, en],
    };
    order.into_iter().flatten().find(|t| !t.trim().is_empty())
}

impl Section {
    pub fn title(&self, lang: Lang) -> Option<&str> {
        localized_title(
            self.title_ru.as_deref(),
            self.title_kk.as_deref(),
            self.title_en.as_deref(),
            lang,
        )
    }
}

impl Topic {
    pub fn title(&self, lang: Lang) -> Option<&str> {
        localized_title(
            self.title_ru.as_deref(),
            self.title_kk.as_deref(),
            self.title_en.as_deref(),
            lang,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [Subject; 18] = [
        Subject::HistoryOfKazakhstan,
        Subject::ReadingLiteracy,
        Subject::MathematicalLiteracy,
        Subject::Mathematics,
        Subject::Physics,
        Subject::Informatics,
        Subject::Geography,
        Subject::Biology,
        Subject::Chemistry,
        Subject::ForeignLanguageEnglish,
        Subject::ForeignLanguageGerman,
        Subject::ForeignLanguageFrench,
        Subject::WorldHistory,
        Subject::FundamentalsOfLaw,
        Subject::KazakhLanguage,
        Subject::RussianLanguage,
        Subject::KazakhLiterature,
        Subject::RussianLiterature,
    ];

    const SECOND: [Subject; 4] = [
        Subject::KazakhLanguage,
        Subject::RussianLanguage,
        Subject::KazakhLiterature,
        Subject::RussianLiterature,
    ];

    /// Strict parse: any invalid embedded file fails the test.
    fn strict() -> Vec<TopicList> {
        FILES
            .iter()
            .map(|raw| serde_json::from_str(raw).expect("file parses"))
            .collect()
    }

    fn blank(s: &Option<String>) -> bool {
        s.as_deref().is_none_or(|t| t.trim().is_empty())
    }

    #[test]
    fn every_embedded_file_parses_and_none_is_skipped() {
        assert_eq!(strict().len(), FILES.len());
        assert_eq!(lists().len(), FILES.len());
    }

    #[test]
    fn invalid_json_is_skipped_without_panicking() {
        let typo = r#"{"subject":"biology","typo":1}"#;
        let parsed = parse_all(&["not json", "{}", typo, FILES[0]]);
        assert_eq!(parsed.len(), 1);
    }

    #[test]
    fn unknown_fields_are_rejected() {
        let raw =
            r#"{"subject":"biology","source":"s","edition":"e","sections":[],"sorce_kk":"x"}"#;
        assert!(serde_json::from_str::<TopicList>(raw).is_err());
    }

    #[test]
    fn every_subject_has_a_native_list_of_complete_sections() {
        for subject in ALL {
            let list = topic_list(subject, Medium::Native).expect("native list");
            assert_eq!(list.medium, Medium::Native, "{subject:?}");
            assert!(!list.sections.is_empty(), "{subject:?}");
            for section in &list.sections {
                assert!(
                    section.title(Lang::Ru).is_some(),
                    "{subject:?}: section title"
                );
                assert!(!section.topics.is_empty(), "{subject:?}: empty section");
            }
        }
    }

    #[test]
    fn second_lists_exist_only_for_language_and_literature() {
        for list in strict().iter().filter(|l| l.medium == Medium::Second) {
            assert!(SECOND.contains(&list.subject), "{:?}", list.subject);
            assert!(!list.sections.is_empty(), "{:?}", list.subject);
            assert!(list.sections.iter().all(|s| !s.topics.is_empty()));
        }
        for subject in ALL {
            let list = topic_list(subject, Medium::Second).unwrap();
            let want = if SECOND.contains(&subject) {
                Medium::Second
            } else {
                Medium::Native
            };
            assert_eq!(list.medium, want, "{subject:?}");
        }
    }

    #[test]
    fn files_are_unique_per_subject_and_medium() {
        let all = strict();
        for (i, a) in all.iter().enumerate() {
            for b in &all[i + 1..] {
                assert!(
                    !(a.subject == b.subject && a.medium == b.medium),
                    "{:?}",
                    a.subject
                );
            }
        }
    }

    #[test]
    fn topic_ids_are_unique_ascii_slugs_with_a_title() {
        for list in strict() {
            let mut seen = std::collections::HashSet::new();
            for topic in list.sections.iter().flat_map(|s| &s.topics) {
                let slug = !topic.id.is_empty()
                    && topic
                        .id
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_');
                assert!(slug, "{:?}: bad id {:?}", list.subject, topic.id);
                assert!(
                    seen.insert(topic.id.clone()),
                    "{:?}: duplicate {}",
                    list.subject,
                    topic.id
                );
                assert!(
                    !(blank(&topic.title_ru) && blank(&topic.title_kk) && blank(&topic.title_en)),
                    "{:?}: {} has no title",
                    list.subject,
                    topic.id
                );
            }
        }
    }

    #[test]
    fn sources_point_to_testcenter() {
        for list in strict() {
            let urls = std::iter::once(&list.source).chain(list.source_kk.iter());
            for url in urls {
                assert!(
                    url.starts_with("https://testcenter.kz/"),
                    "{:?}",
                    list.subject
                );
            }
            assert!(!list.edition.is_empty());
        }
    }

    #[test]
    fn titles_fall_back_in_every_order() {
        let (ru, kk, en) = (Some("ru"), Some("kk"), Some("en"));
        assert_eq!(localized_title(ru, kk, en, Lang::En), Some("en"));
        assert_eq!(localized_title(ru, kk, None, Lang::En), Some("ru"));
        assert_eq!(localized_title(None, kk, None, Lang::En), Some("kk"));
        assert_eq!(localized_title(ru, kk, en, Lang::Ru), Some("ru"));
        assert_eq!(localized_title(None, kk, en, Lang::Ru), Some("kk"));
        assert_eq!(localized_title(None, None, en, Lang::Ru), Some("en"));
        assert_eq!(localized_title(ru, kk, en, Lang::Kk), Some("kk"));
        assert_eq!(localized_title(ru, None, en, Lang::Kk), Some("ru"));
        assert_eq!(localized_title(None, None, en, Lang::Kk), Some("en"));
        assert_eq!(localized_title(None, None, None, Lang::Ru), None);
    }

    #[test]
    fn blank_titles_count_as_missing() {
        let (ru, kk, en) = (Some(""), Some("  \t"), Some("en"));
        assert_eq!(localized_title(ru, kk, en, Lang::Ru), Some("en"));
        assert_eq!(localized_title(ru, kk, en, Lang::Kk), Some("en"));
        assert_eq!(localized_title(ru, kk, Some(" "), Lang::En), None);
        let topic = Topic {
            id: "t".into(),
            title_ru: Some(" ".into()),
            title_kk: Some("kk".into()),
            title_en: None,
            grades: vec![],
            share: None,
        };
        assert_eq!(topic.title(Lang::Ru), Some("kk"));
        let section = Section {
            title_ru: Some(String::new()),
            title_kk: Some("kk".into()),
            title_en: None,
            topics: vec![],
        };
        assert_eq!(section.title(Lang::En), Some("kk"));
    }
}
