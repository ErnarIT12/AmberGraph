import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntPreview } from '@/lib/api/ent';
import type { EntJob, EntJobScope } from '@/store/entJobs';

const sameScope = (a: EntJobScope, b: EntJobScope) =>
  a.subject === b.subject && a.lang === b.lang && a.medium === b.medium && a.mode === b.mode;

/**
 * Official topics there is nothing on. After composing what is asked for now, the ones the sources
 * turned out not to cover; else the ones with no ready task.
 */
export function MissingTopics({
  preview,
  job,
  asked,
}: {
  preview: EntPreview | null;
  job: EntJob | undefined;
  /** What the screen is set to; null without a subject. */
  asked: EntJobScope | null | undefined;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const uncovered = job && asked && sameScope(job.scope, asked) ? job.missing : [];
  const fromSources = uncovered.length > 0;
  // With nothing ready at all, no topic has a task: listing them all would say nothing.
  const topics = fromSources ? uncovered : preview?.items ? preview.missing_topics : [];
  if (topics.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 id={heading} className="text-headline text-fg">
        {t(fromSources ? 'ent.missing.sources' : 'ent.missing.bank')}
      </h3>
      <ul
        tabIndex={0}
        aria-labelledby={heading}
        className="focus-ring max-h-40 shrink-0 list-disc overflow-y-auto rounded-card border-[0.5px] border-border-subtle py-2 pl-8 pr-3 text-callout text-fg"
      >
        {topics.map((topic) => (
          <li key={topic.id}>{topic.title}</li>
        ))}
      </ul>
      <p className="text-footnote text-fg-muted">
        {t(fromSources ? 'ent.missing.sourcesHint' : 'ent.missing.bankHint')}
      </p>
    </div>
  );
}
