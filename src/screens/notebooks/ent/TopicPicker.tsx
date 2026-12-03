import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { EntTopicRef } from '@/lib/api/ent';

/** The official topics of the subject, folded away until wanted. Null means all of them. */
export function TopicPicker({
  topics,
  selected,
  onChange,
}: {
  topics: EntTopicRef[];
  selected: string[] | null;
  onChange: (selected: string[] | null) => void;
}) {
  const { t } = useTranslation();
  const has = (id: string) => selected?.includes(id) ?? true;
  const toggle = (id: string, on: boolean) => {
    const next = topics
      .map((topic) => topic.id)
      .filter((other) => (other === id ? on : has(other)));
    onChange(next.length === topics.length ? null : next);
  };
  return (
    <details className="group min-w-0 flex-1">
      <summary className="focus-ring flex cursor-pointer list-none items-center gap-2 rounded-thumb text-body text-fg">
        <ChevronRight
          size={14}
          strokeWidth={1.8}
          aria-hidden="true"
          className="shrink-0 text-fg-muted transition-transform duration-120 group-open:rotate-90"
        />
        <span className="flex-1">{t('ent.start.topics')}</span>
        <span className="text-callout text-fg-muted">
          {selected
            ? t('ent.start.someTopics', { count: selected.length })
            : t('ent.start.allTopics')}
        </span>
      </summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onChange(null)}>
          {t('ent.start.selectAll')}
        </Button>
        <Button size="sm" onClick={() => onChange([])}>
          {t('ent.start.selectNone')}
        </Button>
      </div>
      <fieldset className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto p-1">
        <legend className="sr-only">{t('ent.start.topics')}</legend>
        {topics.map((topic) => (
          <label key={topic.id} className="flex items-start gap-2 text-callout text-fg">
            <input
              type="checkbox"
              className="focus-ring mt-0.5 size-4 shrink-0"
              checked={has(topic.id)}
              onChange={(event) => toggle(topic.id, event.target.checked)}
            />
            {topic.title}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
