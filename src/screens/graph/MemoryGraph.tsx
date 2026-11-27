import {
  memo,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import type { GraphEdge, ViewBox } from '@/lib/graphLayout';
import { memoryLevel, type MemoryLevel } from '@/lib/memory';
import { nodeRadius } from './demoGraph';
import type { ForceEngine, Point } from './forceLayout';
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
/** A press that moves less than this many screen px is a click, not a drag. */
const DRAG_SLOP = 4;

export interface GraphNodeView {
  id: string;
  /** Seed position, used until `positions` says otherwise. */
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

type DragApi = Pick<ForceEngine, 'dragStart' | 'dragMove' | 'dragEnd'>;

interface MemoryGraphProps {
  nodes: GraphNodeView[];
  /** Where the force layout has put each node now. */
  positions?: ReadonlyMap<string, Point>;
  /** Prerequisite to concept. */
  edges: ReadonlyArray<Pick<GraphEdge, 'from' | 'to'> & { back?: boolean }>;
  viewBox: ViewBox;
  ariaLabel: string;
  /** Graph units per screen px, so text and lines keep their size on screen. */
  unit: number;
  /** Zoomed in far enough to label every node. */
  labelAll?: boolean;
  /** Off: only the hovered, focused or selected node is labelled. */
  showLabels?: boolean;
  /** Nodes coloured and sized by memory level; off draws them all alike. */
  memoryColour?: boolean;
  /** The layout is still being computed: edges and nodes are hidden until it is ready. */
  settling?: boolean;
  selectedId?: string | null;
  /** Without it the nodes are read-only (the demo). */
  onSelect?: (id: string) => void;
  /** Without it the nodes cannot be dragged. */
  drag?: DragApi;
}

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
  x: number;
  y: number;
  glowFilter: string;
  unit: number;
  memoryColour: boolean;
  selected: boolean;
  dimmed: boolean;
  hovered: boolean;
  focused: boolean;
  tabStop: boolean;
  showLabel: boolean;
  draggable: boolean;
  onSelect?: (id: string) => void;
  onHover: (id: string | null) => void;
  onFocus: (id: string) => void;
  onBlur: () => void;
  onPointerDown: (event: PointerEvent<SVGGElement>, id: string) => void;
  onPointerMove: (event: PointerEvent<SVGGElement>) => void;
  onPointerUp: (event: PointerEvent<SVGGElement>) => void;
}

const GraphNode = memo(function GraphNode({
  node,
  x,
  y,
  glowFilter,
  unit,
  memoryColour,
  selected,
  dimmed,
  hovered,
  focused,
  tabStop,
  showLabel,
  draggable,
  onSelect,
  onHover,
  onFocus,
  onBlur,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: GraphNodeProps) {
  const level = memoryLevel(node.retention);
  const r = nodeRadius(level, memoryColour);
  const text = LABEL_PX * Math.min(unit, MAX_UNIT);
  const hollow = memoryColour && level === 'new';

  return (
    <Tooltip content={node.description} side="top">
      <g
        tabIndex={tabStop ? 0 : -1}
        role={onSelect ? 'button' : 'img'}
        aria-label={node.description}
        aria-pressed={onSelect ? selected : undefined}
        data-concept-id={node.id}
        data-dimmed={dimmed || undefined}
        transform={`translate(${x} ${y})`}
        className={cn(
          'group outline-none transition-opacity duration-150',
          dimmed && 'opacity-20',
          draggable ? 'cursor-grab active:cursor-grabbing' : onSelect && 'cursor-pointer',
        )}
        onClick={onSelect && (() => onSelect(node.id))}
        onPointerDown={draggable ? (event) => onPointerDown(event, node.id) : undefined}
        onPointerMove={draggable ? onPointerMove : undefined}
        onPointerUp={draggable ? onPointerUp : undefined}
        onPointerCancel={draggable ? onPointerUp : undefined}
        onPointerEnter={() => onHover(node.id)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => onFocus(node.id)}
        onBlur={onBlur}
      >
        {/* Keyboard focus: the design system's 3px focus ring, plus a hairline that holds 3:1. */}
        {focused && (
          <>
            <circle
              r={r + 9 * unit}
              className="fill-transparent stroke-accent-ring opacity-0 group-focus-visible:opacity-100"
              strokeWidth={3 * unit}
            />
            <circle
              r={r + 6 * unit}
              className="fill-transparent stroke-fg opacity-0 group-focus-visible:opacity-100"
              strokeWidth={1.25 * unit}
            />
          </>
        )}
        {/* Hover is a faint ring; selected is the solid accent one. */}
        {hovered && (
          <circle
            r={r + 4 * unit}
            className="fill-transparent stroke-accent opacity-25"
            strokeWidth={2 * unit}
          />
        )}
        {selected && (
          <circle
            r={r + 4 * unit}
            className="fill-transparent stroke-accent"
            strokeWidth={2 * unit}
          />
        )}
        {memoryColour && level === 'strong' && (
          <circle r={r + 5} className="fill-mem-strong opacity-45" filter={`url(#${glowFilter})`} />
        )}
        <circle
          r={r}
          className={cn(
            memoryColour ? FILL[level] : 'fill-fg-faint',
            hollow ? 'stroke-fg-faint' : 'stroke-border-strong',
          )}
          strokeWidth={(hollow ? 2 : 1.5) * unit}
        />
        {showLabel && (
          <text
            y={r + 5 * unit + text * 0.8}
            textAnchor="middle"
            fontSize={text}
            strokeWidth={4 * Math.min(unit, MAX_UNIT)}
            className="pointer-events-none fill-fg stroke-panel [paint-order:stroke]"
          >
            {truncate(node.label, LABEL_MAX)}
          </text>
        )}
      </g>
    </Tooltip>
  );
});

/**
 * The memory graph as SVG: hairline prerequisite links and nodes that can be dragged. Hovering
 * or focusing a node lights it and its neighbours and dims the rest. The nodes are one Tab
 * stop; arrow keys move to the nearest node in that direction, Enter opens, Esc clears.
 */
export function MemoryGraph({
  nodes,
  positions,
  edges,
  viewBox,
  ariaLabel,
  unit,
  labelAll = false,
  showLabels = true,
  memoryColour = true,
  settling = false,
  selectedId = null,
  onSelect,
  drag,
}: MemoryGraphProps) {
  const glowFilter = `ambg${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-glow`;
  const svg = useRef<SVGSVGElement>(null);
  const press = useRef<{
    id: string;
    at: Point;
    offset: Point;
    origin: Point;
    moved: boolean;
  } | null>(null);
  const justDragged = useRef(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Esc puts the highlight out until the pointer or focus moves to another node.
  const [muted, setMuted] = useState(false);
  const onHover = useCallback((id: string | null) => {
    setHoverId(id);
    setMuted(false);
  }, []);
  const onFocus = useCallback((id: string) => {
    setFocusId(id);
    setActiveId(id);
    setMuted(false);
  }, []);
  const onBlur = useCallback(() => setFocusId(null), []);
  const lead = muted ? null : (hoverId ?? focusId);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const at = (id: string): Point => {
    const node = byId.get(id);
    return positions?.get(id) ?? { x: node?.x ?? 0, y: node?.y ?? 0 };
  };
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

  // What is lit: the hovered or focused node and the ones it links to.
  const lit = useMemo(() => {
    if (!lead) return null;
    return new Set([lead, ...(neighbours.get(lead) ?? [])]);
  }, [lead, neighbours]);

  const labelled = useMemo(() => {
    const ids = new Set<string>();
    for (const id of [selectedId, lead]) {
      if (!id) continue;
      ids.add(id);
      if (showLabels) neighbours.get(id)?.forEach((n) => ids.add(n));
    }
    return ids;
  }, [selectedId, lead, neighbours, showLabels]);

  // The pointer handlers are shared by every node and read the latest values from here, so a
  // frame of the simulation re-renders only the nodes that moved.
  const live = useRef({ unit, at, drag });
  useLayoutEffect(() => {
    live.current = { unit, at, drag };
  });

  /** A pointer position in graph units (the svg's own transform includes zoom and pan). */
  const toGraph = useCallback((event: PointerEvent<SVGGElement>): Point | null => {
    const el = svg.current;
    const matrix = el?.getScreenCTM?.();
    if (!el || !matrix) return null;
    const p = el.createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY;
    const out = p.matrixTransform(matrix.inverse());
    return { x: out.x, y: out.y };
  }, []);

  const onPointerDown = useCallback(
    (event: PointerEvent<SVGGElement>, id: string) => {
      if (event.button !== 0) return;
      const pointer = toGraph(event);
      const node = live.current.at(id);
      justDragged.current = false;
      press.current = {
        id,
        at: { x: event.clientX, y: event.clientY },
        offset: pointer ? { x: node.x - pointer.x, y: node.y - pointer.y } : { x: 0, y: 0 },
        origin: node,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [toGraph],
  );
  const onPointerMove = useCallback(
    (event: PointerEvent<SVGGElement>) => {
      const start = press.current;
      const { drag, unit } = live.current;
      if (!start || !drag) return;
      const dx = event.clientX - start.at.x;
      const dy = event.clientY - start.at.y;
      if (!start.moved) {
        if (Math.hypot(dx, dy) < DRAG_SLOP) return;
        start.moved = true;
        drag.dragStart(start.id, start.origin);
      }
      const pointer = toGraph(event);
      drag.dragMove(
        start.id,
        pointer
          ? { x: pointer.x + start.offset.x, y: pointer.y + start.offset.y }
          : { x: start.origin.x + dx * unit, y: start.origin.y + dy * unit },
      );
    },
    [toGraph],
  );
  const onPointerUp = useCallback((event: PointerEvent<SVGGElement>) => {
    const start = press.current;
    press.current = null;
    if (!start) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (start.moved) {
      justDragged.current = true;
      live.current.drag?.dragEnd(start.id);
    }
  }, []);

  const select = useCallback(
    (id: string) => {
      // The click that ends a drag is not a selection.
      if (justDragged.current) justDragged.current = false;
      else onSelect?.(id);
    },
    [onSelect],
  );

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Escape') {
      setMuted(true);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const id = (event.target as Element)
      .closest('[data-concept-id]')
      ?.getAttribute('data-concept-id');
    if (!id) return;
    if (NAV_KEYS.includes(event.key)) {
      event.preventDefault();
      const next = nextNode(
        nodes.map((n) => ({ id: n.id, ...at(n.id) })),
        id,
        event.key as NavKey,
        neighbours.get(id),
      );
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

  return (
    <svg
      ref={svg}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      role="group"
      aria-label={ariaLabel}
      aria-busy={settling || undefined}
      className="size-full"
      onKeyDown={onKeyDown}
    >
      <defs>
        <filter id={glowFilter} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <g
        className={cn('transition-opacity duration-280', settling && 'opacity-0')}
        aria-hidden={settling ? 'true' : undefined}
      >
        <g aria-hidden="true" fill="none">
          {edges.map(({ from, to, back }) => {
            if (!byId.has(from) || !byId.has(to)) return null;
            const [a, b] = [at(from), at(to)];
            const touched = (id: string | null) => id !== null && (from === id || to === id);
            const active = touched(selectedId) || touched(lead);
            return (
              <line
                key={`${from}-${to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={cn(
                  'transition-opacity duration-150',
                  active ? 'stroke-accent' : 'stroke-border-strong',
                  lit && !touched(lead) && 'opacity-20',
                )}
                strokeWidth={(active ? 2 : 1.25) * unit}
                strokeDasharray={back ? `${3 * unit} ${4 * unit}` : undefined}
              />
            );
          })}
        </g>
        {nodes.map((node) => {
          const p = at(node.id);
          const interesting = !!node.emphasis || labelled.has(node.id);
          return (
            <GraphNode
              key={node.id}
              node={node}
              x={p.x}
              y={p.y}
              glowFilter={glowFilter}
              unit={unit}
              memoryColour={memoryColour}
              selected={node.id === selectedId}
              dimmed={lit !== null && !lit.has(node.id)}
              hovered={node.id === hoverId}
              focused={node.id === focusId}
              tabStop={node.id === tabStop}
              showLabel={showLabels ? !crowded || interesting : labelled.has(node.id)}
              draggable={!!drag}
              onSelect={onSelect && select}
              onHover={onHover}
              onFocus={onFocus}
              onBlur={onBlur}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            />
          );
        })}
      </g>
    </svg>
  );
}
