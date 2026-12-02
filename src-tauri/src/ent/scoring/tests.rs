use super::*;
use crate::ent::tests::{context, item, matching, multiple as multiple_content, single};

fn multiple(keys: &[u8], picked: &[u8]) -> u8 {
    let item = item(multiple_content(keys));
    score(&item, item.id, &Answer::Multiple(picked.to_vec())).unwrap()
}

// Each case is a separate test for a row of Order No. 204, point 18.
// https://old.adilet.zan.kz/rus/docs/V1700015173 (the Russian text quoted below)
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
fn a_single_task_scores_one_or_zero() {
    let item = item(single(4, 2));
    let points = |a| score(&item, item.id, &Answer::Single(a)).unwrap();
    assert_eq!([points(Some(2)), points(Some(1)), points(None)], [1, 0, 0]);
    assert!(score(&item, item.id, &Answer::Single(Some(4))).is_err());
}

#[test]
fn a_context_question_is_scored_by_its_own_id() {
    let item = item(context(3));
    let Content::Context { questions, .. } = &item.content else {
        unreachable!()
    };
    let q = &questions[1];
    let points = |a| score(&item, q.id, &Answer::Single(a)).unwrap();
    assert_eq!(
        [points(Some(q.correct)), points(Some(0)), points(None)],
        [1, 0, 0]
    );
    // The block's own id is not a task, and neither is a foreign one.
    assert!(score(&item, item.id, &Answer::Single(None)).is_err());
    assert!(score(&item, Uuid::new_v4(), &Answer::Single(None)).is_err());
    assert!(score(&item, q.id, &Answer::Multiple(vec![])).is_err());
    assert!(score(&item, q.id, &Answer::Single(Some(4))).is_err());
}

#[test]
fn matching_scores_pairs_by_left_position() {
    let item = item(matching([2, 3]));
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

#[test]
fn multiple_refuses_repeated_or_out_of_range_picks() {
    let item = item(multiple_content(&[0, 1]));
    let result = |picked: &[u8]| score(&item, item.id, &Answer::Multiple(picked.to_vec()));
    assert!(result(&[0, 0]).is_err());
    assert!(result(&[6]).is_err());
    assert_eq!(result(&[0, 1]).unwrap(), 2);
}

#[test]
fn a_key_without_one_to_three_answers_scores_nothing() {
    for keys in [&[][..], &[0, 1, 2, 3][..]] {
        let item = item(multiple_content(keys));
        assert!(score(&item, item.id, &Answer::Multiple(vec![])).is_err());
        assert!(score(&item, item.id, &Answer::Multiple(keys.to_vec())).is_err());
    }
}

#[test]
fn a_task_id_or_answer_kind_that_does_not_fit_is_refused() {
    let item = item(single(4, 0));
    assert!(score(&item, Uuid::new_v4(), &Answer::Single(Some(0))).is_err());
    assert!(score(&item, item.id, &Answer::Multiple(vec![0])).is_err());
    assert!(score(&item, item.id, &Answer::Matching([None, None])).is_err());
}
