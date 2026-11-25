import { memo, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { LAYER_GAP, type GraphEdge, type ViewBox } from '@/lib/graphLayout';
import { memoryLevel, type MemoryLevel } from '@/lib/memory';
import { NODE_RADIUS } from './demoGraph';
import { NAV_KEYS, nextNode, type NavKey } from './nav';

const FILL: Record<MemoryLevel, string> = {
  strong: 'fill-mem-strong',
  good: 'fill-mem-good',
  fading: 'fill-mem-fading',
  weak: 'fill-mem-weak',
  new: 'fill-panel',
};

const LABEL_MAX = 22;
/** Above this many nodes only the interesting ones get a label, until the user zooms in. */
const LABELS_ALL_UP_TO = 40;
/** Labels and lines are drawn at this many screen px whatever the zoom; text is never scaled past x5. */
const LABEL_PX = 12;
const MAX_UNIT = 5;

export interface GraphNodeView {
  id: string;
  x: number;
  y: number;
  /** FSRS retrievability 0..1, or null for a concept not studied yet. */
  retention: number | null;
  label: string;
  /** Tooltip and accessible name: the full title and the memory state. */
  description: string;
  /** Weak or due: labelled even in a crowded graph. */
  emphasis?: boolean;
}

interface MemoryGraphProps {
  nodes: GraphNodeView[];
  /** Prerequisite to concept. */
  edges: ReadonlyArray<Pick<GraphEdge, 'from' | 'to'> & { back?: boolean }>;
  viewBox: ViewBox;
  ariaLabel: string;
  /** Graph units per screen px, so text and lines keep their size on screen. */
  unit: number;
  /** Zoomed in far enough to label every node. */
  labelAll?: boolean;
  /** Title of the band of concepts without links, at its top-left. */
  band?: { x: number; y: number; text: string } | null;
  selectedId?: string | null;
  /** Without it the nodes are read-only (the demo). */
  onSelect?: (id: string) => void;
}

/** Characters that fit between two columns at this scale (about 6.5px each), at least 7. */
const fitChars = (unit: number) =>
  Math.min(LABEL_MAX, Math.max(7, Math.floor((LAYER_GAP / unit - 16) / 6.5)));

/** Cuts at a word end where there is one, so "Fundamental theorem of calculus" reads "Fundamental theorem…". */
const truncate = (label: string, max: number) => {
  const chars = [...label];
  if (chars.length <= max) return label;
  const cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 8 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

interface GraphNodeProps {
  node: GraphNodeView;
  glowFilter: string;
  unit: number;
  selected: boolean;
  tabStop: boolean;
  showLabel: boolean;
  /** Longest label, in characters. */
  labelMax: number;
  onSelect?: (id: string) => void;
  onHover: (id: string | null) => void;
  onActive: (id: string) => void;
}

const GraphNode = memo(function GraphNode({
  node,
  glowFilter,
  unit,
  selected,
  tabStop,
  showLabel,
  labelMax,
  onSelect,
  onHover,
  onActive,
}: GraphNodeProps) {
  const level = memoryLevel(node.retention);
  const r = NODE_RADIUS[level];
  const text = LABEL_PX * Math.min(unit, MAX_UNIT);
  const ring = { cx: node.x, cy: node.y } as const;

  return (
    <Tooltip content={node.description} side="top">
      <g
        tabIndex={tabStop ? 0 : -1}
        role={onSelect ? 'button' : 'img'}
        aria-label={node.description}
        aria-pressed={onSelect ? selected : undefined}
        data-concept-id={node.id}
        className={cn('group outline-none', onSelect ? 'cursor-pointer' : 'cursor-default')}
        onClick={onSelect && (() => onSelect(node.id))}
        onPointerEnter={() => onHover(node.id)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => {
          onHover(node.id);
          onActive(node.id);
        }}
        onBlur={() => onHover(null)}
      >
        {/* Keyboard focus: the design system's 3px focus ring, plus a hairline that holds 3:1. */}
        <circle
          {...ring}
          r={r + 9 * unit}
          className="fill-transparent stroke-accent-ring opacity-0 group-focus-visible:opacity-100"
          strokeWidth={3 * unit}
        />
        <circle
          {...ring}
          r={r + 6 * unit}
          className="fill-transparent stroke-fg opacity-0 group-focus-visible:opacity-100"
          strokeWidth={1.25 * unit}
        />
        {/* Hover is a faint ring; selected is the solid accent one. */}
        <circle
          {...ring}
          r={r + 4 * unit}
          className="fill-transparent stroke-accent opacity-0 transition-opacity duration-150 group-hover:opacity-25"
          strokeWidth={2 * unit}
        />
        {selected && (
          <circle
            {...ring}
            r={r + 4 * unit}
            className="fill-transparent stroke-accent"
            strokeWidth={2 * unit}
          />
        )}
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
          className={cn(FILL[level], level === 'new' ? 'stroke-fg-faint' : 'stroke-border-strong')}
          strokeWidth={(level === 'new' ? 2 : 1.5) * unit}
        />
        {showLabel && (
          <text
            x={node.x}
            y={node.y + r + 5 * unit + text * 0.8}
            textAnchor="middle"
            fontSize={text}
            strokeWidth={4 * Math.min(unit, MAX_UNIT)}
            className="pointer-events-none fill-fg stroke-panel [paint-order:stroke]"
          >
            {truncate(node.label, labelMax)}
          </text>
        )}
      </g>
    </Tooltip>
  );
});

/**
 * The memory graph as SVG: nodes coloured and sized by memory level, hairline prerequisite
 * edges. The nodes are one Tab stop; arrow keys move between them.
 */
export function MemoryGraph({
  nodes,
  edges,
  viewBox,
  ariaLabel,
  unit,
  labelAll = false,
  band,
  selectedId = null,
  onSelect,
}: MemoryGraphProps) {
  const glowFilter = `ambg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-glow`;
  const svg = useRef<SVGSVGElement>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const crowded = nodes.length > LABELS_ALL_UP_TO && !labelAll;
  const tabStop = [activeId, selectedId].find((id) => id && byId.has(id)) ?? nodes[0]?.id;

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

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const id = (event.target as Element)
      .closest('[data-concept-id]')
      ?.getAttribute('data-concept-id');
    if (!id) return;
    if (NAV_KEYS.includes(event.key)) {
      event.preventDefault();
      const next = nextNode(nodes, id, event.key as NavKey);
      if (!next) return;
      setActiveId(next.id);
      [...(svg.current?.querySelectorAll<SVGGElement>('[data-concept-id]') ?? [])]
        .find((el) => el.dataset.conceptId === next.id)
        ?.focus();
    } else if ((event.key === 'Enter' || event.key === ' ') && onSelect) {
      event.preventDefault();
      onSelect(id);
    }
  };

  const text = LABEL_PX * Math.min(unit, MAX_UNIT);
  const fit = fitChars(unit);

  return (
    <svg
      ref={svg}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      role="group"
      aria-label={ariaLabel}
      className="size-full"
      onKeyDown={onKeyDown}
    >
      <defs>
        <filter id={glowFilter} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      {band && (
        <text x={band.x} y={band.y} fontSize={text} className="fill-fg-muted font-medium">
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
              strokeWidth={(active ? 2 : 1.25) * unit}
              strokeDasharray={back ? `${3 * unit} ${4 * unit}` : undefined}
            />
          );
        })}
      </g>
      {nodes.map((node) => (
        <GraphNode
          key={node.id}
          node={node}
          glowFilter={glowFilter}
          unit={unit}
          selected={node.id === selectedId}
          tabStop={node.id === tabStop}
          showLabel={!crowded || !!node.emphasis || labelled.has(node.id)}
          labelMax={node.id === selectedId || node.id === hoverId ? LABEL_MAX : fit}
          onSelect={onSelect}
          onHover={setHoverId}
          onActive={setActiveId}
        />
      ))}
    </svg>
  );
}
