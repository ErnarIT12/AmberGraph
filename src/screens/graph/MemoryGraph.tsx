import { memo, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import type { GraphEdge, ViewBox } from '@/lib/graphLayout';
import { memoryLevel, type MemoryLevel } from '@/lib/memory';
import { NODE_RADIUS } from './demoGraph';

const FILL: Record<MemoryLevel, string> = {
  strong: 'fill-mem-strong',
  good: 'fill-mem-good',
  fading: 'fill-mem-fading',
  weak: 'fill-mem-weak',
  new: 'fill-mem-new',
};

const LABEL_MAX = 22;
/** Above this many nodes only the hovered and selected nodes and their neighbours get a label. */
const LABELS_ALL_UP_TO = 40;

export interface GraphNodeView {
  id: string;
  x: number;
  y: number;
  /** FSRS retrievability 0..1, or null for a concept not studied yet. */
  retention: number | null;
  label: string;
  /** Tooltip and accessible name: the full title and the memory state. */
  description: string;
}

interface MemoryGraphProps {
  nodes: GraphNodeView[];
  /** Prerequisite to concept. */
  edges: ReadonlyArray<Pick<GraphEdge, 'from' | 'to'> & { back?: boolean }>;
  viewBox: ViewBox;
  ariaLabel: string;
  /** Title of the band of concepts without links, at its top-left. */
  band?: { x: number; y: number; text: string } | null;
  selectedId?: string | null;
  /** Without it the nodes are read-only (the demo). */
  onSelect?: (id: string) => void;
}

/** Cuts at a word end where there is one, so "Fundamental theorem of calculus" reads "Fundamental theorem…". */
const truncate = (label: string) => {
  const chars = [...label];
  if (chars.length <= LABEL_MAX) return label;
  const cut = chars.slice(0, LABEL_MAX - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 8 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

interface GraphNodeProps {
  node: GraphNodeView;
  glowFilter: string;
  selected: boolean;
  showLabel: boolean;
  onSelect?: (id: string) => void;
  onHover: (id: string | null) => void;
}

const GraphNode = memo(function GraphNode({
  node,
  glowFilter,
  selected,
  showLabel,
  onSelect,
  onHover,
}: GraphNodeProps) {
  const level = memoryLevel(node.retention);
  const r = NODE_RADIUS[level];
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect?.(node.id);
  };

  return (
    <Tooltip content={node.description} side="top">
      <g
        tabIndex={0}
        role={onSelect ? 'button' : 'img'}
        aria-label={node.description}
        aria-pressed={onSelect ? selected : undefined}
        data-concept-id={node.id}
        className={cn('group outline-none', onSelect ? 'cursor-pointer' : 'cursor-default')}
        onClick={onSelect && (() => onSelect(node.id))}
        onKeyDown={onSelect && onKeyDown}
        onPointerEnter={() => onHover(node.id)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => onHover(node.id)}
        onBlur={() => onHover(null)}
      >
        <circle
          cx={node.x}
          cy={node.y}
          r={r + 7}
          className={cn(
            'fill-transparent stroke-accent transition-opacity duration-150 group-hover:opacity-60 group-focus-visible:opacity-100',
            selected ? 'opacity-100' : 'opacity-0',
          )}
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
        {showLabel && (
          <text
            x={node.x}
            y={node.y + r + 14}
            textAnchor="middle"
            className="pointer-events-none fill-fg stroke-panel text-[11px] [paint-order:stroke] stroke-[4px]"
          >
            {truncate(node.label)}
          </text>
        )}
      </g>
    </Tooltip>
  );
});

/** The memory graph as SVG: nodes coloured and sized by memory level, hairline prerequisite edges. */
export function MemoryGraph({
  nodes,
  edges,
  viewBox,
  ariaLabel,
  band,
  selectedId = null,
  onSelect,
}: MemoryGraphProps) {
  const glowFilter = `ambg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-glow`;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const crowded = nodes.length > LABELS_ALL_UP_TO;

  const neighbours = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const { from, to } of edges) {
      map.set(from, (map.get(from) ?? new Set()).add(to));
      map.set(to, (map.get(to) ?? new Set()).add(from));
    }
    return map;
  }, [edges]);

  const labelled = useMemo(() => {
    const ids = new Set<string>();
    for (const id of [selectedId, hoverId]) {
      if (!id) continue;
      ids.add(id);
      neighbours.get(id)?.forEach((n) => ids.add(n));
    }
    return ids;
  }, [selectedId, hoverId, neighbours]);

  return (
    <svg
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      role="group"
      aria-label={ariaLabel}
      className="size-full"
    >
      <defs>
        <filter id={glowFilter} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      {band && (
        <text x={band.x} y={band.y} className="fill-fg-muted text-[12px] font-medium">
          {band.text}
        </text>
      )}
      <g aria-hidden="true" fill="none">
        {edges.map(({ from, to, back }) => {
          const a = byId.get(from);
          const b = byId.get(to);
          if (!a || !b) return null;
          const active = selectedId !== null && (from === selectedId || to === selectedId);
          const mid = (a.x + b.x) / 2;
          return (
            <path
              key={`${from}-${to}`}
              d={`M${a.x} ${a.y}C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`}
              className={active ? 'stroke-accent' : 'stroke-border-strong'}
              strokeWidth={active ? 1.75 : 1}
              strokeDasharray={back ? '3 4' : undefined}
            />
          );
        })}
      </g>
      {nodes.map((node) => (
        <GraphNode
          key={node.id}
          node={node}
          glowFilter={glowFilter}
          selected={node.id === selectedId}
          showLabel={!crowded || labelled.has(node.id)}
          onSelect={onSelect}
          onHover={setHoverId}
        />
      ))}
    </svg>
  );
}
