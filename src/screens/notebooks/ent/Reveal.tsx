import { Check, CircleDot, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntTaskView } from '@/lib/api/ent';
import type { Source } from '@/lib/api/notebooks';
import { cn } from '@/lib/cn';
import { CitationChip } from '../CitationChip';
import { Markdown } from '../Markdown';
import type { ExamTask } from './exam';

/** Why the key is what it is, with a chip for each passage it names. */
export function Explanation({
  text,
  sources,
  lang,
}: {
  text: string;
  sources: Source[];
  /** The language of the task, which the explanation is written in. */
  lang: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <>
      <h4 className="text-callout font-semibold text-fg-muted">{t('ent.exam.explanation')}</h4>
      <div lang={lang}>
        <Markdown text={text} sources={sources} reading />
      </div>
    </>
  );
}

/** What a checked practice task reveals: the points, why, and the passages it rests on. */
export function Reveal({
  task,
  reveal,
  lang,
}: {
  lang: string | undefined;
  task: ExamTask;
  reveal: NonNullable<EntTaskView['reveal']>;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const maximum = task.kind === 'matching' || task.kind === 'multiple' ? 2 : 1;
  const full = reveal.points === maximum;
  const Icon = full ? Check : reveal.points === 0 ? X : CircleDot;
  // Check or Retry has just gone, and the disabled choices cannot hold focus: it comes here.
  useEffect(() => {
    const held = document.activeElement;
    if (held === document.body || held?.matches(':disabled')) box.current?.focus();
  }, []);
  return (
    <div ref={box} tabIndex={-1} role="status" className="flex flex-col gap-2 outline-none">
      <p
        className={cn(
          'flex items-center gap-1.5 text-headline',
          full ? 'text-success' : reveal.points === 0 ? 'text-danger' : 'text-accent-text',
        )}
      >
        <Icon size={16} strokeWidth={2} aria-hidden="true" />
        {t('ent.exam.points', { points: reveal.points, count: maximum })}
      </p>
      <Explanation text={reveal.explanation} sources={reveal.cites} lang={lang} />
      <p className="text-footnote text-fg-muted">
        {t('notebooks.item.sources')}{' '}
        {reveal.cites.map((source) => (
          <CitationChip key={source.n} source={source} />
        ))}
      </p>
    </div>
  );
}
