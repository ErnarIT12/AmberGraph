import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { Anchor, Concept } from '@/lib/api/concepts';
import { layoutGraph } from '@/lib/graphLayout';
import { baseName } from '@/lib/path';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { ConceptList, type ConceptGroup } from './ConceptList';
import { ConceptPanel } from './ConceptPanel';
import { EmptyGraph } from './EmptyGraph';
import { GraphCanvas } from './GraphCanvas';
import { MemoryGraph, type GraphNodeView } from './MemoryGraph';

type View = 'graph' | 'list';

/** Above this many concepts the canvas gets hard to read and says so. */
const LARGE_GRAPH = 300;

/** Pushes `value` onto the list stored under `key`. */
function push<V>(map: Map<string, V[]>, key: string, value: V) {
  map.set(key, [...(map.get(key) ?? []), value]);
}

function focusConcept(id: string) {
  const el = [...document.querySelectorAll<HTMLElement>('[data-concept-id]')].find(
    (node) => node.dataset.conceptId === id,
  );
  el?.focus();
}

/** The Graph screen on the user's own concepts. */
export function ConceptGraph() {
  const { t } = useTranslation();
  const concepts = useConceptsStore((s) => s.concepts);
  const memory = useConceptsStore((s) => s.memory);
  const documents = useLibraryStore((s) => s.documents);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('graph');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ id: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { loadConcepts, loadMemory } = useConceptsStore.getState();
      await loadConcepts();
      await loadMemory();
      if (alive) setReady(true);
    })();
    void useLibraryStore.getState().load();
    return () => {
      alive = false;
    };
  }, []);

  const layout = useMemo(() => layoutGraph(concepts), [concepts]);
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const { builds, leads } = useMemo(() => {
    const builds = new Map<string, Concept[]>();
    const leads = new Map<string, Concept[]>();
    for (const { from, to } of layout.edges) {
      const [a, b] = [byId.get(from), byId.get(to)];
      if (!a || !b) continue;
      push(builds, to, a);
      push(leads, from, b);
    }
    return { builds, leads };
  }, [layout, byId]);

  const nodes = useMemo<GraphNodeView[]>(
    () =>
      layout.nodes.flatMap(({ id, x, y }) => {
        const concept = byId.get(id);
        if (!concept) return [];
        const retention = memory[id]?.retrievability ?? null;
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
          },
        ];
      }),
    [layout, byId, memory, t],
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
  const buildsOn = useMemo(
    () => new Map([...builds].map(([id, list]) => [id, list.map((c) => c.title)])),
    [builds],
  );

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
      document_id: anchor.note,
      title: sourceName(anchor),
      chunk_id: '',
      snippet: anchor.quote,
      start: 0,
      end: 0,
      start_utf16: anchor.start,
      end_utf16: anchor.end,
    });

  if (!ready) return null;
  if (concepts.length === 0) return <EmptyGraph />;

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
          note={concepts.length > LARGE_GRAPH ? t('graph.large') : undefined}
        >
          <MemoryGraph
            nodes={nodes}
            edges={layout.edges}
            viewBox={layout.viewBox}
            ariaLabel={t('graph.canvas', { count: concepts.length })}
            band={layout.bandTitle && { ...layout.bandTitle, text: t('graph.unlinked') }}
            selectedId={selectedId}
            onSelect={select}
          />
        </GraphCanvas>
      ) : (
        <div className="relative h-full bg-panel">
          <ConceptList
            groups={groups}
            memory={memory}
            buildsOn={buildsOn}
            selectedId={selectedId}
            panelOpen={!!selected}
            onSelect={select}
          />
        </div>
      )}
      {selected && (
        <ConceptPanel
          concept={selected}
          memory={memory[selected.id]}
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
