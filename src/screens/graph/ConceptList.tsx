import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GroupHeader } from '@/components/ui/Group';
import { MemoryDot } from '@/components/ui/MemoryDot';
import type { Concept, ConceptMemory } from '@/lib/api/concepts';
import { cn } from '@/lib/cn';
import { memoryLevel } from '@/lib/memory';

export interface ConceptGroup {
  /** Layer number, or null for the concepts without links. */
  layer: number | null;
  concepts: Concept[];
}

interface ConceptListProps {
  groups: ConceptGroup[];
  memory: Record<string, ConceptMemory>;
  /** Titles of the concepts each one builds on. */
  buildsOn: ReadonlyMap<string, string[]>;
  selectedId: string | null;
  panelOpen: boolean;
  /** Quiet notes above the first group. */
  notices?: ReactNode;
  onSelect: (id: string) => void;
}

/** The graph as a list: the accessible twin of the canvas, grouped by prerequisite depth. */
export function ConceptList({
  groups,
  memory,
  buildsOn,
  selectedId,
  panelOpen,
  notices,
  onSelect,
}: ConceptListProps) {
  const { t, i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, { style: 'narrow', type: 'conjunction' });
  const heading = (layer: number | null) =>
    layer === null
      ? t('graph.unlinked')
      : layer === 0
        ? t('graph.list.foundations')
        : t('graph.list.step', { n: layer + 1 });

  return (
    <div className="absolute inset-0 overflow-y-auto pt-(--toolbar-h)">
      <div
        className={cn(
          'flex max-w-(--content-w) flex-col gap-8 pb-8 pl-(--gutter) pt-6',
          panelOpen
            ? 'pr-[calc(var(--gutter)+312px)] min-[1100px]:pr-[calc(var(--gutter)+352px)]'
            : 'pr-(--gutter)',
        )}
      >
        {notices}
        {groups.map(({ layer, concepts }) => {
          const id = `graph-group-${layer ?? 'unlinked'}`;
          return (
            <section key={id} aria-labelledby={id}>
              <GroupHeader id={id}>{heading(layer)}</GroupHeader>
              <ul className="overflow-hidden rounded-card border-[0.5px] border-border-subtle bg-elevated shadow-card">
                {concepts.map((concept) => {
                  const retention = memory[concept.id]?.retrievability ?? null;
                  const needs = buildsOn.get(concept.id) ?? [];
                  return (
                    <li
                      key={concept.id}
                      className="relative not-first:before:absolute not-first:before:left-4 not-first:before:right-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-border-subtle"
                    >
                      <button
                        type="button"
                        data-concept-id={concept.id}
                        aria-pressed={concept.id === selectedId}
                        onClick={() => onSelect(concept.id)}
                        className={cn(
                          'focus-ring flex min-h-(--row-h) w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-120 ease-out hover:bg-hover active:bg-active focus-visible:-outline-offset-3!',
                          concept.id === selectedId && 'bg-active',
                        )}
                      >
                        <MemoryDot level={memoryLevel(retention)} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-body text-fg">{concept.title}</span>
                          {needs.length > 0 && (
                            <span className="truncate text-callout text-fg-muted">
                              {t('graph.list.buildsOn', { names: list.format(needs) })}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-callout tabular-nums text-fg-muted">
                          {retention === null
                            ? t('graph.list.new')
                            : t('graph.list.retained', { percent: Math.round(retention * 100) })}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
