import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '@/components/ui/Tooltip';
import type { MemoryLevel } from '@/lib/memory';
import {
  DEMO_EDGES,
  DEMO_NODES,
  GRAPH_VIEWBOX,
  NODE_RADIUS,
  levelOf,
  type DemoNode,
} from './demoGraph';

const FILL: Record<MemoryLevel, string> = {
  strong: 'fill-mem-strong',
  good: 'fill-mem-good',
  fading: 'fill-mem-fading',
  weak: 'fill-mem-weak',
  new: 'fill-mem-new',
};

function GraphNode({ node, glowFilter }: { node: DemoNode; glowFilter: string }) {
  const { t } = useTranslation();
  const level = levelOf(node);
  const r = NODE_RADIUS[level];
  const name = t(`graph.node.${node.id}`);
  const percent = node.retention === null ? null : Math.round(node.retention * 100);
  const description =
    percent === null
      ? t('graph.tooltip.new', { name })
      : t('graph.tooltip.retained', { name, percent });

  return (
    <Tooltip content={description} side="top">
      <g
        tabIndex={0}
        role="img"
        aria-label={description}
        className="group cursor-default outline-none"
      >
        <circle
          cx={node.x}
          cy={node.y}
          r={r + 7}
          className="fill-transparent stroke-accent opacity-0 transition-opacity duration-150 group-hover:opacity-60 group-focus-visible:opacity-100"
          strokeWidth={1.5}
        />
        {level === 'strong' && (
          <circle
            cx={node.x}
            cy={node.y}
            r={r + 5}
            className="fill-mem-strong opacity-45"
            filter={`url(#${glowFilter})`}
          />
        )}
        <circle
          cx={node.x}
          cy={node.y}
          r={r}
          className={`${FILL[level]} stroke-border`}
          strokeWidth={1.5}
        />
        <text
          x={node.x}
          y={node.y + r + 15}
          textAnchor="middle"
          className="fill-fg-muted stroke-panel text-[13px] [paint-order:stroke] stroke-[4px] group-hover:fill-fg"
        >
          {name}
        </text>
      </g>
    </Tooltip>
  );
}

/** Static demo memory graph: fixed positions, colours and sizes from the memory scale. */
export function MemoryGraph() {
  const { t } = useTranslation();
  const glowFilter = `ambg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-glow`;
  const byId = new Map(DEMO_NODES.map((node) => [node.id, node]));

  return (
    <svg
      viewBox={`${GRAPH_VIEWBOX.x} ${GRAPH_VIEWBOX.y} ${GRAPH_VIEWBOX.width} ${GRAPH_VIEWBOX.height}`}
      role="group"
      aria-label={t('graph.aria', { count: DEMO_NODES.length })}
      className="size-full"
    >
      <defs>
        <filter id={glowFilter} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <g aria-hidden="true" className="stroke-border-strong" strokeWidth={1}>
        {DEMO_EDGES.map(([from, to]) => {
          const a = byId.get(from);
          const b = byId.get(to);
          if (!a || !b) return null;
          return <line key={`${from}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
      </g>
      {DEMO_NODES.map((node) => (
        <GraphNode key={node.id} node={node} glowFilter={glowFilter} />
      ))}
    </svg>
  );
}
