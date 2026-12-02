//! Non-creative ENT subject formats (НЦТ, 2026).
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Subject {
    HistoryOfKazakhstan,
    ReadingLiteracy,
    MathematicalLiteracy,
    Mathematics,
    Physics,
    Informatics,
    Geography,
    Biology,
    Chemistry,
    ForeignLanguageEnglish,
    ForeignLanguageGerman,
    ForeignLanguageFrench,
    WorldHistory,
    FundamentalsOfLaw,
    KazakhLanguage,
    RussianLanguage,
    KazakhLiterature,
    RussianLiterature,
}

pub const PROFILE_SUBJECTS: &[Subject] = &[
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

/// Every single-choice and context question has four options (Order No. 204, point 45(6)).
pub const OPTIONS: usize = 4;
pub const MINUTES_PER_TASK: u8 = 2;
/// Percentages in A, B, C order.
pub const DIFFICULTY_PERCENT: [u8; 3] = [50, 30, 20];
pub const OVERALL_THRESHOLD: u8 = 50;
pub const NATIONAL_UNIVERSITY_THRESHOLD: u8 = 65;
pub const HEALTHCARE_THRESHOLD: u8 = 70;
pub const EDUCATION_AND_LAW_THRESHOLD: u8 = 75;

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Blueprint {
    pub single: u8,
    /// Number of questions in each stimulus block: the sizes a context item may have.
    pub context_blocks: &'static [u8],
    pub matching: u8,
    pub multiple: u8,
    pub threshold: u8,
}

impl Blueprint {
    pub fn tasks(&self) -> u8 {
        self.single + self.context_blocks.iter().sum::<u8>() + self.matching + self.multiple
    }

    pub fn maximum(&self) -> u8 {
        self.tasks() + self.matching + self.multiple
    }
}

impl Subject {
    pub fn blueprint(self) -> Blueprint {
        let (single, context_blocks, matching, multiple, threshold): (_, &[u8], _, _, _) =
            match self {
                Self::HistoryOfKazakhstan => (10, &[5, 5], 0, 0, 5),
                Self::ReadingLiteracy => (0, &[2, 3, 5], 0, 0, 3),
                Self::MathematicalLiteracy => (10, &[], 0, 0, 3),
                _ => (25, &[5], 5, 5, 5),
            };
        Blueprint {
            single,
            context_blocks,
            matching,
            multiple,
            threshold,
        }
    }
}
