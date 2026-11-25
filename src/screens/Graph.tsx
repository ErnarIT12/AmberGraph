import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { Badge } from '@/components/ui/Badge';
import { isDemo } from '@/lib/demo';
import { ConceptGraph } from './graph/ConceptGraph';
import { DEMO_EDGES, DEMO_NODES, GRAPH_VIEWBOX } from './graph/demoGraph';
import { GraphCanvas } from './graph/GraphCanvas';
import { MemoryGraph, type GraphNodeView } from './graph/MemoryGraph';

const DEMO_LINKS = DEMO_EDGES.map(([from, to]) => ({ from, to }));
const DEMO_POINTS = new Map(DEMO_NODES.map((node) => [node.id, node]));

function DemoGraph() {
  const { t } = useTranslation();
  const nodes = useMemo<GraphNodeView[]>(
    () =>
      DEMO_NODES.map((node) => {
        const name = t(`graph.node.${node.id}`);
        return {
          ...node,
          label: name,
          description:
            node.retention === null
              ? t('graph.tooltip.new', { name })
              : t('graph.tooltip.retained', { name, percent: Math.round(node.retention * 100) }),
        };
      }),
    [t],
  );
  return (
    <>
      <ToolbarActions>
        <Badge variant="accent">{t('graph.demo')}</Badge>
      </ToolbarActions>
      <GraphCanvas viewBox={GRAPH_VIEWBOX} points={DEMO_POINTS}>
        {({ unit, labelAll }) => (
          <MemoryGraph
            nodes={nodes}
            edges={DEMO_LINKS}
            viewBox={GRAPH_VIEWBOX}
            ariaLabel={t('graph.aria', { count: DEMO_NODES.length })}
            unit={unit}
            labelAll={labelAll}
          />
        )}
      </GraphCanvas>
    </>
  );
}

/** Full-bleed canvas on the user's concepts; `?demo=1` shows sample data instead. */
export function Graph() {
  const { t } = useTranslation();
  return (
    <>
      <h1 className="sr-only">{t('graph.title')}</h1>
      {isDemo() ? <DemoGraph /> : <ConceptGraph />}
    </>
  );
}
