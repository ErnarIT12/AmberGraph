import type { EntAnswer, EntContentView } from '@/lib/api/ent';
import { ChoiceList } from './ChoiceList';
import { chosenOptions } from './exam';
import { MatchingRows } from './MatchingRows';

/** The choices of a task with `answer` marked, and the key when `correct` gives it. */
export function TaskChoices({
  labelledBy,
  content,
  answer,
  correct,
  lang,
  onPick,
}: {
  labelledBy: string;
  content: Exclude<EntContentView, { kind: 'context' }>;
  answer: EntAnswer;
  correct: EntAnswer | null;
  lang: string | undefined;
  onPick: (option: number, row?: number) => void;
}) {
  if (content.kind === 'matching')
    return (
      <MatchingRows
        left={content.left}
        right={content.right}
        selected={answer.kind === 'matching' ? answer.selected : [null, null]}
        correct={correct?.kind === 'matching' ? correct.selected : null}
        lang={lang}
        onPick={onPick}
      />
    );
  return (
    <ChoiceList
      labelledBy={labelledBy}
      multiple={content.kind === 'multiple'}
      options={content.options}
      selected={chosenOptions(answer)}
      correct={correct ? chosenOptions(correct) : null}
      lang={lang}
      onPick={onPick}
    />
  );
}
