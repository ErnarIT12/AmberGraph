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
    "ымыз", "іміз", "ыңыз", "іңіз", "мыз", "міз", "ңыз", "ңіз", "ым", "ім", "ың", "ің", "сы", "сі",
    "ы", "і",
];
const PLURAL: &[&str] = &["лар", "лер", "дар", "дер", "тар", "тер"];
// The forms in -ғы/-гі are the same endings before a possessive (хандық, хандығы).
const DERIVATION: &[&str] = &[
    "лық", "лік", "дық", "дік", "тық", "тік", "лығы", "лігі", "дығы", "дігі", "тығы", "тігі",
    "сыз", "сіз", "шы", "ші",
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
        "ды" | "ді" | "дың" | "дің" | "дар" | "дер" | "дық" | "дік" | "дығы" | "дігі" => {
            !VOWELS.contains(last)
        }
        _ if ending.starts_with(['т', 'қ', 'к', 'п']) => VOICELESS.contains(last),
        _ => true,
    }
}

/// What is left of `word` after each ending removed, longest ending first; the last is the stem.
/// The steps before it matter: «қарағандыда» must still meet «қарағанды», whose own tail looks
/// like an ending.
pub(super) fn stems(mut word: &str) -> Vec<&str> {
    let mut forms = Vec::new();
    let mut layers: &[&[&str]] = &LAYERS;
    while let Some((layer, root)) = layers
        .iter()
        .enumerate()
        .flat_map(|(layer, endings)| {
            endings.iter().filter_map(move |ending| {
                let root = word.strip_suffix(ending)?;
                fits(root, ending).then_some((layer, root))
            })
        })
        .min_by_key(|(_, root)| root.len())
    {
        forms.push(root);
        word = root;
        layers = &layers[layer + 1..];
    }
    forms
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
            ("хандықтың", &["хандық", "хан"]),
            ("ормансыз", &["орман"]),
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
