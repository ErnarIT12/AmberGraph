import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { MemoryDot } from '@/components/ui/MemoryDot';
import type { Anchor, Concept, ConceptMemory } from '@/lib/api/concepts';
import { formatShortDate } from '@/lib/date';
import { memoryLevel } from '@/lib/memory';

interface ConceptPanelProps {
  concept: Concept;
  memory: ConceptMemory | undefined;
  /** Current time in ms. */
  now: number;
  builds: Concept[];
  leads: Concept[];
  /** Name of the source an anchor points into. */
  sourceName: (anchor: Anchor) => string;
  onSelect: (id: string) => void;
  onOpenPassage: (anchor: Anchor) => void;
  onClose: () => void;
}

function Links({
  title,
  concepts,
  onSelect,
}: {
  title: string;
  concepts: Concept[];
  onSelect: (id: string) => void;
}) {
  if (concepts.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-headline text-fg">{title}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {concepts.map((concept) => (
          <li key={concept.id} className="max-w-full">
            <Button size="sm" className="max-w-full" onClick={() => onSelect(concept.id)}>
              <span className="truncate">{concept.title}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Floating glass panel with one concept: memory, definition, neighbours and its source passages. */
export function ConceptPanel({
  concept,
  memory,
  now,
  builds,
  leads,
  sourceName,
  onSelect,
  onOpenPassage,
  onClose,
}: ConceptPanelProps) {
  const { t, i18n } = useTranslation();
  const root = useRef<HTMLElement>(null);
  const retention = memory?.retrievability ?? null;
  const percent = retention === null ? 0 : Math.round(retention * 100);

  // Opening or switching concept moves focus here; Esc in Graph hands it back to the node.
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, [concept.id]);

  let memoryLine = t('graph.panel.new');
  if (retention !== null) {
    memoryLine =
      memory?.due == null
        ? t('graph.panel.retention', { percent })
        : memory.due * 1000 <= now
          ? t('graph.panel.retentionDue', { percent })
          : t('graph.panel.retentionNext', {
              percent,
              date: formatShortDate(new Date(memory.due * 1000), i18n.language),
            });
  }

  return (
    <aside
      ref={root}
      tabIndex={-1}
      aria-label={t('graph.panel.label')}
      className="glass absolute bottom-4 right-4 top-[calc(var(--toolbar-h)+0.5rem)] flex w-70 min-[1100px]:w-80 flex-col gap-4 overflow-y-auto rounded-panel p-4 outline-none"
    >
      <header className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 wrap-break-word text-title3 text-fg">{concept.title}</h2>
        <IconButton
          label={t('graph.panel.close')}
          icon={<X size={16} strokeWidth={1.6} aria-hidden="true" />}
          onClick={onClose}
          className="-mr-1 -mt-0.5"
        />
      </header>
      <p className="flex items-center gap-2 text-callout text-fg-muted">
        <MemoryDot level={memoryLevel(retention)} />
        {memoryLine}
      </p>
      {concept.definition.trim() && (
        <p className="whitespace-pre-wrap wrap-break-word text-body text-fg">
          {concept.definition.trim()}
        </p>
      )}
      <Links title={t('graph.panel.buildsOn')} concepts={builds} onSelect={onSelect} />
      <Links title={t('graph.panel.leadsTo')} concepts={leads} onSelect={onSelect} />
      {concept.sources.length > 0 && (
        <section>
          <h3 className="mb-2 text-headline text-fg">{t('graph.panel.sources')}</h3>
          <ul className="flex flex-col gap-3">
            {concept.sources.map((anchor) => {
              const name = sourceName(anchor);
              return (
                <li key={`${anchor.note}:${anchor.start}`} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-callout text-fg">{name}</span>
                    <Button
                      size="sm"
                      aria-label={t('graph.panel.openPassageIn', { name })}
                      onClick={() => onOpenPassage(anchor)}
                    >
                      {t('graph.panel.openPassage')}
                    </Button>
                  </div>
                  <p className="line-clamp-2 text-footnote text-fg-muted">{anchor.quote}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </aside>
  );
}
