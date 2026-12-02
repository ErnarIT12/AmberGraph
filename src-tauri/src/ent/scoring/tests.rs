use super::*;
use crate::ent::tests::{item, options};

fn multiple(keys: &[u8], picked: &[u8]) -> u8 {
    let item = item(Content::Multiple {
        stem: "Question".into(),
        options: options(),
        correct: keys.to_vec(),
    });
    score(&item, item.id, &Answer::Multiple(picked.to_vec())).unwrap()
}

// Each case is a separate test for a row of Order No. 204, point 18.
// https://old.adilet.zan.kz/kaz/docs/V1700015173/compare
macro_rules! row {
    ($name:ident, $keys:expr, $picked:expr, $points:expr) => {
        #[test]
        fn $name() {
            assert_eq!(multiple($keys, $picked), $points);
        }
    };
}
row!(one_correct, &[0], &[0], 2);
row!(one_correct_one_wrong, &[0], &[0, 1], 1);
row!(one_key_two_wrong, &[0], &[0, 1, 2], 0);
row!(both_correct, &[0, 1], &[1, 0], 2);
row!(one_of_two, &[0, 1], &[1], 1);
row!(one_of_two_one_wrong, &[0, 1], &[1, 2], 1);
row!(both_and_one_wrong, &[0, 1], &[0, 1, 2], 1);
row!(two_keys_two_wrong, &[0, 1], &[0, 1, 2, 3], 0);
row!(all_three, &[0, 1, 2], &[2, 1, 0], 2);
row!(two_of_three, &[0, 1, 2], &[2, 0], 1);
row!(two_of_three_one_wrong, &[0, 1, 2], &[0, 2, 3], 1);
// “при выборе трех правильных ответов и одного неправильного ответа оценивается в один балл”
row!(all_three_one_wrong, &[0, 1, 2], &[0, 1, 2, 3], 1);
row!(one_of_three, &[0, 1, 2], &[1], 0);
row!(three_keys_two_wrong, &[0, 1, 2], &[0, 1, 2, 3, 4], 0);
row!(no_selection, &[0], &[], 0);
row!(wrong_only, &[0], &[1], 0);

#[test]
fn single_correct_option() {
    assert_eq!(single(2, Some(2), 4).unwrap(), 1);
}
#[test]
fn single_wrong_or_missing() {
    assert_eq!(single(2, Some(1), 4).unwrap(), 0);
    assert_eq!(single(2, None, 4).unwrap(), 0);
}

#[test]
fn matching_scores_pairs_by_left_position() {
    let item = item(Content::Matching {
        stem: "Match".into(),
        left: options(),
        right: options(),
        correct: [2, 3],
    });
    for (picked, points) in [
        ([Some(2), Some(3)], 2),
        ([None, Some(3)], 1),
        ([Some(2), Some(2)], 1),
        ([Some(3), Some(2)], 0),
        ([None, None], 0),
    ] {
        assert_eq!(
            score(&item, item.id, &Answer::Matching(picked)).unwrap(),
            points
        );
    }
    assert!(score(&item, item.id, &Answer::Matching([Some(4), None])).is_err());
}
