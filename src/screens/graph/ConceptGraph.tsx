import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { Anchor, Concept } from '@/lib/api/concepts';
import { layoutGraph, push } from '@/lib/graphLayout';
import { baseName } from '@/lib/path';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { ConceptList, type ConceptGroup } from './ConceptList';
import { ConceptPanel } from './ConceptPanel';
import { EmptyGraph, LoadFailed } from './EmptyGraph';
import { GraphCanvas } from './GraphCanvas';
import { MemoryGraph, type GraphNodeView } from './MemoryGraph';
import { useNow } from './useNow';

type View = 'graph' | 'list';

/** Above this many concepts the canvas gets hard to read and says so. */
const LARGE_GRAPH = 300;
/** Below this retrievability a concept is weak. */
const WEAK = 0.5;

function focusConcept(id: string) {
  [...document.querySelectorAll<HTMLElement>('[data-concept-id]')]
    .find((node) => node.dataset.conceptId === id)
    ?.focus();
}

/** The Graph screen on the user's own concepts. */
export function ConceptGraph() {
  const { t } = useTranslation();
  const concepts = useConceptsStore((s) => s.concepts);
  const conceptsFailed = useConceptsStore((s) => s.conceptsFailed);
  const memory = useConceptsStore((s) => s.memory);
  const memoryFailed = useConceptsStore((s) => s.memoryFailed);
  const documents = useLibraryStore((s) => s.documents);
  const now = useNow();
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('graph');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ id: string } | null>(null);

  const load = useCallback(async () => {
    const { loadConcepts, loadMemory } = useConceptsStore.getState();
    await loadConcepts();
    await loadMemory();
  }, []);

  useEffect(() => {
    void load().then(() => setReady(true));
    void useLibraryStore.getState().load();
  }, [load]);

  const layout = useMemo(() => layoutGraph(concepts), [concepts]);
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const { builds, leads, buildsOn } = useMemo(() => {
    const builds = new Map<string, Concept[]>();
    const leads = new Map<string, Concept[]>();
    const buildsOn = new Map<string, string[]>();
    for (const { from, to } of layout.edges) {
      const [a, b] = [byId.get(from), byId.get(to)];
      if (!a || !b) continue;
      push(builds, to, a);
      push(leads, from, b);
      push(buildsOn, to, a.title);
    }
    return { builds, leads, buildsOn };
  }, [layout, byId]);

  const nodes = useMemo<GraphNodeView[]>(
    () =>
      layout.nodes.flatMap(({ id, x, y }) => {
        const concept = byId.get(id);
        if (!concept) return [];
        const retention = memory[id]?.retrievability ?? null;
        const due = memory[id]?.due;
        const name = concept.title;
        return [
          {
            id,
            x,
            y,
            retention,
            label: name,
            description:
              retention === null
                ? t('graph.tooltip.new', { name })
                : t('graph.tooltip.retained', { name, percent: Math.round(retention * 100) }),
            emphasis:
              retention !== null && (retention < WEAK || (due != null && due * 1000 <= now)),
          },
        ];
      }),
    [layout, byId, memory, now, t],
  );
  const points = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  const groups = useMemo<ConceptGroup[]>(() => {
    const named = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
    const all: ConceptGroup[] = layout.layers.map((ids, layer) => ({
      layer,
      concepts: named(ids),
    }));
    if (layout.unlinked.length) all.push({ layer: null, concepts: named(layout.unlinked) });
    return all;
  }, [layout, byId]);

  // A concept that is gone (deleted, or the list reloaded) cannot stay selected.
  if (selectedId !== null && !byId.has(selectedId)) setSelectedId(null);
  const selected = selectedId ? byId.get(selectedId) : undefined;

  // Every selection brings its node into the area the panel leaves free.
  const select = useCallback((id: string) => {
    setSelectedId(id);
    setReveal({ id });
  }, []);
  const close = () => {
    if (!selectedId) return;
    const id = selectedId;
    setSelectedId(null);
    focusConcept(id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && selected) {
      event.preventDefault();
      close();
    }
  };

  const sourceName = (anchor: Anchor) =>
    documents.find((doc) => doc.id === anchor.note)?.title ?? baseName(anchor.path);
  const openPassage = (anchor: Anchor) =>
    void useLibraryStore.getState().openNote(anchor.note, {
      title: sourceName(anchor),
      start_utf16: anchor.start,
      end_utf16: anchor.end,
    });

  if (!ready) return null;
  if (concepts.length === 0) return conceptsFailed ? <LoadFailed onRetry={load} /> : <EmptyGraph />;

  const retry = (
    <Button size="sm" variant="plain" onClick={() => void load()}>
      {t('graph.error.retry')}
    </Button>
  );
  const notices =
    conceptsFailed || memoryFailed || concepts.length > LARGE_GRAPH ? (
      <div className="flex flex-col items-start gap-1 text-footnote text-fg-muted">
        {conceptsFailed && (
          <p className="flex items-center gap-1">
            {t('graph.error.concepts')} {retry}
          </p>
        )}
        {memoryFailed && (
          <p className="flex items-center gap-1">
            {t('graph.error.memory')} {retry}
          </p>
        )}
        {concepts.length > LARGE_GRAPH && <p>{t('graph.large')}</p>}
      </div>
    ) : null;

  return (
    <div className="relative h-full" onKeyDown={onKeyDown}>
      <ToolbarActions>
        <SegmentedControl<View>
          label={t('graph.view.label')}
          value={view}
          onChange={setView}
          options={[
            { value: 'graph', label: t('graph.view.graph') },
            { value: 'list', label: t('graph.view.list') },
          ]}
        />
      </ToolbarActions>
      {view === 'graph' ? (
        <GraphCanvas
          viewBox={layout.viewBox}
          points={points}
          reveal={reveal}
          panelOpen={!!selected}
          notices={notices}
          onBackgroundClick={() => setSelectedId(null)}
        >
          {({ unit, labelAll }) => (
            <MemoryGraph
              nodes={nodes}
              edges={layout.edges}
              viewBox={layout.viewBox}
              ariaLabel={t('graph.canvas', { count: concepts.length })}
              unit={unit}
              labelAll={labelAll}
              band={layout.bandTitle && { ...layout.bandTitle, text: t('graph.unlinked') }}
              selectedId={selectedId}
              onSelect={select}
            />
          )}
        </GraphCanvas>
      ) : (
        <div className="relative h-full bg-panel">
          <ConceptList
            groups={groups}
            memory={memory}
            buildsOn={buildsOn}
            selectedId={selectedId}
            panelOpen={!!selected}
            notices={notices}
            onSelect={select}
          />
        </div>
      )}
      {selected && (
        <ConceptPanel
          concept={selected}
          memory={memory[selected.id]}
          now={now}
          builds={builds.get(selected.id) ?? []}
          leads={leads.get(selected.id) ?? []}
          sourceName={sourceName}
          onSelect={select}
          onOpenPassage={openPassage}
          onClose={close}
        />
      )}
    </div>
  );
}
