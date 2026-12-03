//! Light Kazakh suffix stripping for keyword retrieval, written for Amber: noun endings and just
//! enough sound rules to keep them off look-alike words. The grammar used is cited in rag-eval.md.

// Layers from the end of a word toward its root; at most one ending per layer.
const CASE: &[&str] = &[
    "ның",
    "нің",
    "дың",
    "дің",
    "тың",
    "тің",
    "дан",
    "ден",
    "тан",
    "тен",
    "нан",
    "нен",
    "нда",
    "нде",
    "мен",
    "бен",
    "пен",
    "ға",
    "ге",
    "қа",
    "ке",
    "на",
    "не",
    "да",
    "де",
    "та",
    "те",
    "ны",
    "ні",
    "ды",
    "ді",
    "ты",
    "ті",
    "н",
    "дағы",
    "дегі",
    "тағы",
    "тегі",
    "ндағы",
    "ндегі",
];
const POSSESSIVE: &[&str] = &[
    "ымыз", "іміз", "ыңыз", "іңіз", "мыз", "міз", "ңыз", "ңіз", "сы", "сі", "ы", "і",
];
const PLURAL: &[&str] = &["лар", "лер", "дар", "дер", "тар", "тер"];
// The forms in -ғы/-гі take the derivation off with its possessive in one step (хандығы).
const DERIVATION: &[&str] = &[
    "лық", "лік", "дық", "дік", "тық", "тік", "лығы", "лігі", "дығы", "дігі", "тығы", "тігі", "шы",
    "ші",
];
const LAYERS: [&[&str]; 4] = [CASE, POSSESSIVE, PLURAL, DERIVATION];

const VOWELS: &str = "аәеёоөұүыіэя";
// б, в, г and д are devoiced at the end of a loanword (клубта, заводтың).
const VOICELESS: &str = "кқпстфхһцчшщбвгд";

/// Whether `ending` can follow `root`, which must keep at least three letters.
fn fits(root: &str, ending: &str) -> bool {
    let Some(last) = root.chars().nth(2).and(root.chars().next_back()) else {
        return false;
    };
    match ending {
        // These follow a third-person possessive vowel. In Қазақстан-да the н belongs to the name.
        "н" | "на" | "не" | "нда" | "нде" | "ндағы" | "ндегі" => {
            matches!(last, 'ы' | 'і')
        }
        "сы" | "сі" | "ны" | "ні" => VOWELS.contains(last),
        // After a vowel these start with н or л instead.
        "ды" | "ді" | "дың" | "дің" | "дар" | "дер" | "дық" | "дік" | "дығы" | "дігі"
            if VOWELS.contains(last) =>
        {
            false
        }
        _ if ending.starts_with(['д', 'ғ', 'г', 'б']) => !VOICELESS.contains(last),
        _ if ending.starts_with(['т', 'қ', 'к', 'п']) => VOICELESS.contains(last),
        _ => true,
    }
}

pub(super) fn is_ending(word: &str) -> bool {
    LAYERS.iter().any(|layer| layer.contains(&word))
}

/// The forms of `word` left as its endings come off, longest ending first. Every step is kept:
/// «қарағандыда» must still meet «қарағанды», whose own tail looks like an ending. A step that
/// can be read two ways gives both.
pub(super) fn stems(word: &str) -> Vec<String> {
    let mut forms = Vec::new();
    let mut word = word.to_owned();
    let mut layers: &[&[&str]] = &LAYERS;
    loop {
        let longest = layers
            .iter()
            .enumerate()
            .flat_map(|(layer, endings)| endings.iter().map(move |&ending| (layer, ending)))
            .filter(|(_, ending)| {
                word.strip_suffix(ending)
                    .is_some_and(|root| fits(root, ending))
            })
            .max_by_key(|(_, ending)| ending.len());
        let Some((layer, ending)) = longest else {
            return forms;
        };
        // «құрылысы» is құрылы+сы or құрылыс+ы, «ауданы» is ауда+ны or аудан+ы.
        if matches!(ending, "сы" | "сі" | "ны" | "ні") {
            forms.push(word[..word.len() - 'ы'.len_utf8()].to_owned());
        }
        word.truncate(word.len() - ending.len());
        // Before a possessive vowel a final қ, к or п is voiced: аумақ, аумағы.
        if ending.starts_with(['ы', 'і']) {
            let voiceless = match word.chars().next_back() {
                Some('ғ') => Some('қ'),
                Some('г') => Some('к'),
                Some('б') => Some('п'),
                _ => None,
            };
            if let Some(voiceless) = voiceless {
                forms.push(word.clone());
                word.pop();
                word.push(voiceless);
            }
        }
        forms.push(word.clone());
        layers = &layers[layer + 1..];
    }
}

#[cfg(test)]
mod tests {
    use super::stems;

    #[test]
    fn strips_longest_ending_in_grammatical_order() {
        for (word, expected) in [
            ("мемлекетте", &["мемлекет"][..]),
            ("мемлекеттің", &["мемлекет"]),
            ("кітаптарымыздан", &["кітаптарымыз", "кітаптар", "кітап"]),
            ("көлдерінде", &["көлдері", "көлдер", "көл"]),
            ("көлдердегі", &["көлдер", "көл"]),
            ("жұмысшылардың", &["жұмысшылар", "жұмысшы", "жұмыс"]),
            ("жайлаудағы", &["жайлау"]),
            ("хандығы", &["хан"]),
            ("хандығымыз", &["хандығ", "хандық", "хан"]),
            ("хандықтың", &["хандық", "хан"]),
            ("құрылысының", &["құрылысы", "құрылыс", "құрылы"]),
            ("қарағандыда", &["қарағанды", "қарағанд"]),
            ("алматыда", &["алматы", "алмат"]),
        ] {
            assert_eq!(stems(word), expected, "{word}");
        }
    }

    #[test]
    fn leaves_short_roots_and_endings_that_cannot_follow_them() {
        for word in ["көл", "суға", "елдер", "ұлы", "ауыл", "арқа"] {
            assert!(stems(word).is_empty(), "{word}");
        }
        // Russian words are read as Kazakh too: т- cannot follow р or о, nor -ды a vowel.
        for (word, stem) in [("карты", "карт"), ("поэты", "поэт"), ("народы", "народ")]
        {
            assert_eq!(stems(word), [stem], "{word}");
        }
    }
}
