import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { Anchor, Concept } from '@/lib/api/concepts';
import { layoutGraph, push } from '@/lib/graphLayout';
import { memoryLevel } from '@/lib/memory';
import { baseName } from '@/lib/path';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { useNotebooksStore } from '@/store/notebooks';
import { ConceptList, type ConceptGroup } from './ConceptList';
import { ConceptPanel } from './ConceptPanel';
import { EmptyGraph, LoadFailed } from './EmptyGraph';
import { nodeRadius } from './demoGraph';
import { useForceLayout } from './forceLayout';
import { GraphCanvas } from './GraphCanvas';
import { GraphSettingsPanel } from './GraphSettingsPanel';
import { inNotebook, useGraphSettings } from './graphSettings';
import { MemoryGraph, type GraphNodeView } from './MemoryGraph';
import { useNow } from './useNow';

type View = 'graph' | 'list';

/** Above this many concepts the canvas gets hard to read and says so. */
const LARGE_GRAPH = 300;
/** Below this retrievability a concept is weak. */
const WEAK = 0.5;
/** Up to this many nodes every label is drawn, so the layout leaves room for them. */
const LABELLED = 40;
const LABEL_CHARS = 22;
const NONE: never[] = [];
const NO_LINKS: never[] = [];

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
  const notebooks = useNotebooksStore((s) => s.notebooks);
  const now = useNow();
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('graph');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ id: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fits, setFits] = useState(0);
  const { settings, change, reset } = useGraphSettings();

  const load = useCallback(async () => {
    const { loadConcepts, loadMemory } = useConceptsStore.getState();
    await loadConcepts();
    await loadMemory();
  }, []);

  // A saved notebook filter needs the notebooks, so the screen waits for both.
  useEffect(() => {
    void Promise.all([load(), useNotebooksStore.getState().load()]).then(() => setReady(true));
    void useLibraryStore.getState().load();
  }, [load]);

  const notebook = notebooks.find((n) => n.id === settings.notebookId);
  const visible = useMemo(() => inNotebook(concepts, notebook), [concepts, notebook]);
  // The layered layout only seeds the force simulation (and orders the list view).
  const layout = useMemo(() => layoutGraph(visible), [visible]);
  const byId = useMemo(() => new Map(visible.map((c) => [c.id, c])), [visible]);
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

  const { memoryColour, labels } = settings;
  const forceNodes = useMemo(
    () =>
      layout.nodes.map(({ id, x, y }) => {
        const concept = byId.get(id);
        const level = memoryLevel(memory[id]?.retrievability ?? null);
        const name = [...(concept?.title ?? '')].length;
        // Room for the node and, while labels are drawn, the text under it.
        const room =
          labels && layout.nodes.length <= LABELLED ? 8 + 1.5 * Math.min(name, LABEL_CHARS) : 8;
        return { id, x, y, radius: nodeRadius(level, memoryColour) + room };
      }),
    [layout, byId, memory, memoryColour, labels],
  );
  // Past LARGE_GRAPH the list is all there is: no layout is computed for a canvas nobody sees.
  const large = visible.length > LARGE_GRAPH;
  const { positions, settling, bounds, drag } = useForceLayout(
    large ? NONE : forceNodes,
    large ? NO_LINKS : layout.edges,
    {
      repulsion: settings.repulsion,
      linkDistance: settings.linkDistance,
      linkStrength: settings.linkStrength,
    },
  );
  // Nodes move while the layout settles; the view only changes when a layout is built or Fit is pressed.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `fits` asks for a fresh measure
  const viewBox = useMemo(() => bounds(), [bounds, fits, settling]);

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
    setSettingsOpen(false);
    setReveal({ id });
  }, []);
  const close = () => {
    if (!selectedId) return;
    const id = selectedId;
    setSelectedId(null);
    focusConcept(id);
  };

  const closeSettings = () => {
    setSettingsOpen(false);
    document.querySelector<HTMLElement>('[data-graph-settings]')?.focus();
  };
  const toggleSettings = () => {
    setSelectedId(null);
    setSettingsOpen((open) => !open);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    if (selected) {
      event.preventDefault();
      close();
    } else if (settingsOpen) {
      event.preventDefault();
      closeSettings();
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
    conceptsFailed || memoryFailed || large || visible.length === 0 ? (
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
        {large && <p>{t('graph.large')}</p>}
        {visible.length === 0 && <p>{t('graph.filter.empty')}</p>}
      </div>
    ) : null;

  return (
    <div className="relative h-full" onKeyDown={onKeyDown}>
      <ToolbarActions>
        {!large && (
          <SegmentedControl<View>
            label={t('graph.view.label')}
            value={view}
            onChange={setView}
            options={[
              { value: 'graph', label: t('graph.view.graph') },
              { value: 'list', label: t('graph.view.list') },
            ]}
          />
        )}
        <IconButton
          variant="glass"
          label={t('graph.settings.label')}
          icon={<SlidersHorizontal size={16} strokeWidth={1.6} aria-hidden="true" />}
          aria-expanded={settingsOpen}
          data-graph-settings=""
          onClick={toggleSettings}
        />
      </ToolbarActions>
      {view === 'graph' && !large ? (
        <GraphCanvas
          viewBox={viewBox}
          points={positions}
          reveal={reveal}
          panelOpen={!!selected || settingsOpen}
          notices={notices}
          legend={memoryColour}
          onBackgroundClick={() => setSelectedId(null)}
          onFit={() => setFits((n) => n + 1)}
        >
          {({ unit, labelAll }) => (
            <MemoryGraph
              nodes={nodes}
              edges={layout.edges}
              positions={positions}
              viewBox={viewBox}
              ariaLabel={t('graph.canvas', { count: visible.length })}
              unit={unit}
              labelAll={labelAll}
              showLabels={labels}
              memoryColour={memoryColour}
              settling={settling}
              selectedId={selectedId}
              onSelect={select}
              drag={drag}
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
            panelOpen={!!selected || settingsOpen}
            notices={notices}
            onSelect={select}
          />
        </div>
      )}
      {settingsOpen && (
        <GraphSettingsPanel
          settings={settings}
          notebooks={notebooks}
          onChange={change}
          onReset={reset}
          onClose={closeSettings}
        />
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
