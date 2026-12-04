import { BookOpen } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { EntItem } from '@/lib/api/ent';
import { titleWithPages } from '@/lib/noteText';
import { useEntResults } from '@/store/entResults';
import { useLibraryStore } from '@/store/library';
import { Markdown } from '../Markdown';
import { Stimulus } from './ContextTask';
import { keyOf, type TaskRow } from './results';
import { Explanation } from './Reveal';
import { TaskChoices } from './TaskChoices';

type Cite = EntItem['cites'][number];

/** A cited passage as the attempt saved it. */
function SourceCard({ cite, gone }: { cite: Cite; gone: boolean }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-col items-start gap-2 rounded-card border-[0.5px] border-border bg-elevated px-4 py-3">
      <p className="text-callout font-semibold text-fg">
        <span className="tabular-nums text-fg-muted">[{cite.n}]</span>{' '}
        {titleWithPages(t, cite.title, cite)}
      </p>
      <blockquote className="min-w-0 max-w-full">
        <Markdown text={cite.quote} reading />
      </blockquote>
      {gone ? (
        <p className="text-footnote text-fg-muted">{t('ent.results.gone')}</p>
      ) : (
        <Button
          size="sm"
          data-source={cite.n}
          // Starts with the words on the button, and says which source.
          aria-label={t('ent.results.openSourceOf', {
            n: cite.n,
            title: titleWithPages(t, cite.title, cite),
          })}
          icon={<BookOpen size={14} strokeWidth={1.6} aria-hidden="true" />}
          onClick={() => void useLibraryStore.getState().openNote(cite.document_id, cite)}
        >
          {t('ent.results.openSource')}
        </Button>
      )}
    </li>
  );
}

/** The whole task with the student's answer, the key, the explanation and the sources. */
export function TaskReview({
  panel,
  id,
  row,
  textAt,
}: {
  panel: string;
  id: string;
  row: TaskRow;
  textAt: number | null;
}) {
  const { t } = useTranslation();
  const stem = useId();
  const documents = useLibraryStore((s) => s.documents);
  // Only a library that was read can say that a source has left it.
  const known = useLibraryStore((s) => s.loaded && !s.vaultError);
  const gone = (cite: Cite) => known && !documents.some((d) => d.id === cite.document_id);
  const { item, question } = row;
  const { content, lang, cites } = item;

  return (
    <div
      id={panel}
      data-review={row.id}
      // Opening the reader takes the screen away: the control used is where focus comes back to.
      onClickCapture={(event) => {
        const used = (event.target as Element).closest<HTMLElement>('[data-cite], [data-source]');
        if (!used) return;
        const { cite, source } = used.dataset;
        useEntResults.getState().remember(id, {
          focus: { task: row.id, kind: cite ? 'cite' : 'source', n: Number(cite ?? source) },
        });
      }}
      className="flex flex-col gap-3 border-t-[0.5px] border-border-subtle bg-app px-4 py-4"
    >
      {content.kind === 'context' &&
        (textAt === null ? (
          <Stimulus text={content.stimulus} lang={lang} className="bg-elevated" />
        ) : (
          <p className="text-callout text-fg-muted">
            {t('ent.results.textAt', { number: textAt })}
          </p>
        ))}
      <div id={stem} lang={lang} className="*:max-w-none *:text-reading *:font-semibold">
        <Markdown text={row.stem} />
      </div>
      <TaskChoices
        labelledBy={stem}
        content={
          content.kind !== 'context'
            ? content
            : { kind: 'single', stem: row.stem, options: question!.options }
        }
        answer={row.answer}
        correct={keyOf(row)}
        lang={lang}
        onPick={() => undefined}
      />
      {row.skipped && <p className="text-callout text-fg-muted">{t('ent.results.noAnswer')}</p>}
      <Explanation
        text={question?.explanation ?? item.explanation}
        sources={cites.filter((cite) => !gone(cite))}
        lang={lang}
      />
      <h4 className="text-callout font-semibold text-fg-muted">{t('notebooks.item.sources')}</h4>
      <ul className="flex flex-col gap-2">
        {cites.map((cite) => (
          <SourceCard key={cite.n} cite={cite} gone={gone(cite)} />
        ))}
      </ul>
    </div>
  );
}
