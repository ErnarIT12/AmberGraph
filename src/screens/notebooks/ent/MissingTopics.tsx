import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntPreview } from '@/lib/api/ent';
import type { EntJob } from '@/store/entJobs';

/**
 * Official topics there is nothing on. After composing, the ones the sources turned out not to
 * cover; before that, the ones the bank has no task on.
 */
export function MissingTopics({
  preview,
  job,
}: {
  preview: EntPreview | null;
  job: EntJob | undefined;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const uncovered = job?.missing ?? [];
  const fromSources = uncovered.length > 0;
  // An empty bank has nothing on any topic: listing them all would say nothing.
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
