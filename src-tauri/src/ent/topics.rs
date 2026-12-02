//! Official ENT topic lists per subject.
//!
//! The JSON files in `topics/` are extracted from the НЦТ 2026 subject specifications
//! published at testcenter.kz (each file's `source` is its PDF). Headings appear only in
//! the language the specification prints; nothing is translated or invented. Kazakh and
//! Russian language and literature also have a `.second.json` list for schools whose
//! language of instruction is not the subject's language.
use super::blueprint::Subject;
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

#[derive(Debug, Deserialize)]
pub struct TopicList {
    pub subject: Subject,
    #[serde(default)]
    pub medium: Medium,
    pub source: String,
    pub edition: String,
    pub sections: Vec<Section>,
}

#[derive(Debug, Deserialize)]
pub struct Section {
    pub title_ru: Option<String>,
    pub title_kk: Option<String>,
    pub title_en: Option<String>,
    pub topics: Vec<Topic>,
}

#[derive(Debug, Deserialize)]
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

fn lists() -> &'static [TopicList] {
    static LISTS: OnceLock<Vec<TopicList>> = OnceLock::new();
    LISTS.get_or_init(|| {
        FILES
            .iter()
            .map(|raw| serde_json::from_str(raw).expect("embedded ENT topic list is valid"))
            .collect()
    })
}

/// The topic list for `subject`; `Medium::Second` falls back to the native list when the
/// subject has no second-language variant.
pub fn topic_list(subject: Subject, medium: Medium) -> Option<&'static TopicList> {
    let find = |m| {
        lists()
            .iter()
            .find(|l| l.subject == subject && l.medium == m)
    };
    find(medium).or_else(|| find(Medium::Native))
}

/// A title in `lang`, else the other of ru/kk, else English.
pub fn localized_title<'a>(
    ru: Option<&'a str>,
    kk: Option<&'a str>,
    en: Option<&'a str>,
    lang: Lang,
) -> Option<&'a str> {
    match lang {
        Lang::En => en.or(ru).or(kk),
        Lang::Ru => ru.or(kk).or(en),
        Lang::Kk => kk.or(ru).or(en),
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

    fn parsed() -> Vec<TopicList> {
        FILES
            .iter()
            .map(|raw| serde_json::from_str(raw).expect("file parses"))
            .collect()
    }

    #[test]
    fn every_subject_has_a_native_list_with_topics() {
        for subject in ALL {
            let list = topic_list(subject, Medium::Native).expect("native list");
            assert_eq!(list.medium, Medium::Native, "{subject:?}");
            assert!(
                list.sections.iter().any(|s| !s.topics.is_empty()),
                "{subject:?}"
            );
        }
    }

    #[test]
    fn second_variants_exist_only_for_language_and_literature() {
        let mut with_second: Vec<Subject> = parsed()
            .iter()
            .filter(|l| l.medium == Medium::Second)
            .map(|l| l.subject)
            .collect();
        let expected = [
            Subject::KazakhLanguage,
            Subject::RussianLanguage,
            Subject::KazakhLiterature,
            Subject::RussianLiterature,
        ];
        with_second.sort_by_key(|s| format!("{s:?}"));
        let mut want = expected.to_vec();
        want.sort_by_key(|s| format!("{s:?}"));
        assert_eq!(with_second, want);
        for subject in ALL.iter().filter(|s| !expected.contains(s)) {
            let list = topic_list(*subject, Medium::Second).unwrap();
            assert_eq!(list.medium, Medium::Native);
        }
        let second = topic_list(Subject::KazakhLanguage, Medium::Second).unwrap();
        assert_eq!(second.medium, Medium::Second);
    }

    #[test]
    fn files_are_unique_per_subject_and_medium() {
        let all = parsed();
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
        for list in parsed() {
            let mut seen = std::collections::HashSet::new();
            for topic in list.sections.iter().flat_map(|s| &s.topics) {
                let slug = !topic.id.is_empty()
                    && topic
                        .id
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == 95);
                assert!(slug, "{:?}: bad id {:?}", list.subject, topic.id);
                assert!(
                    seen.insert(topic.id.clone()),
                    "{:?}: duplicate {}",
                    list.subject,
                    topic.id
                );
                assert!(
                    topic.title_ru.is_some()
                        || topic.title_kk.is_some()
                        || topic.title_en.is_some(),
                    "{:?}: {} has no title",
                    list.subject,
                    topic.id
                );
            }
        }
    }

    #[test]
    fn sources_point_to_testcenter() {
        for list in parsed() {
            assert!(
                list.source.starts_with("https://testcenter.kz/"),
                "{:?}",
                list.subject
            );
            assert!(!list.edition.is_empty());
        }
    }

    #[test]
    fn title_falls_back_across_languages() {
        let topic = Topic {
            id: "t".into(),
            title_ru: None,
            title_kk: Some("kk".into()),
            title_en: Some("en".into()),
            grades: vec![],
            share: None,
        };
        assert_eq!(topic.title(Lang::Ru), Some("kk"));
        assert_eq!(topic.title(Lang::Kk), Some("kk"));
        assert_eq!(topic.title(Lang::En), Some("en"));
        let bare = Topic {
            title_en: None,
            ..topic
        };
        assert_eq!(bare.title(Lang::En), Some("kk"));
    }
}
