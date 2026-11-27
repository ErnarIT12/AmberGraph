import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { StudioItem } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { ZoomControls } from '../../graph/ZoomControls';
import { clampZoom, stepZoom, ZOOM_FIT, zoomAround, type Pan } from '../../graph/zoom';
import { layoutTree, navigate, type MapLayout, type MapNode, type NavKey } from './mindmapLayout';
import { Outline } from './Outline';

type MapItem = Extract<StudioItem, { kind: 'mindmap' }>;

const TREE_KEYS: readonly string[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
];
/** Labels stay at their 13px size at least; a big tree is panned to rather than shrunk. */
const MIN_SCALE = 1;
/** A small tree fills the pane, but is not blown up past this. */
const MAX_SCALE = 1.5;
/** Space around the drawing, in px. */
const MARGIN = 16;
const REVEAL_MARGIN = 48;

function Edge({ from, to }: { from: MapNode; to: MapNode }) {
  const x1 = from.x + from.w;
  const y1 = from.y + from.h / 2;
  const x2 = to.x;
  const y2 = to.y + to.h / 2;
  const mid = (x1 + x2) / 2;
  return (
    <path
      d={`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`}
      className="fill-none stroke-border-strong"
      strokeWidth={1.5}
    />
  );
}

interface NodeProps {
  node: MapNode;
  tabStop: boolean;
  onFocus: (id: string) => void;
  onToggle: (id: string) => void;
}

function Node({ node, tabStop, onFocus, onToggle }: NodeProps) {
  const root = node.depth === 0;
  const cy = node.h / 2;
  return (
    <g
      role="treeitem"
      aria-level={node.depth + 1}
      aria-expanded={node.branch ? node.expanded : undefined}
      aria-label={node.title}
      tabIndex={tabStop ? 0 : -1}
      data-node={node.id}
      transform={`translate(${node.x} ${node.y})`}
      className="group outline-none"
      onFocus={() => onFocus(node.id)}
    >
      <rect
        x={-4}
        y={-4}
        width={node.w + 8}
        height={node.h + 8}
        rx={12}
        className="fill-transparent stroke-accent-ring opacity-0 group-focus-visible:opacity-100"
        strokeWidth={3}
      />
      <rect
        width={node.w}
        height={node.h}
        rx={8}
        className={cn(
          root ? 'fill-accent-soft stroke-accent' : 'fill-elevated stroke-border-strong',
          'group-focus-visible:stroke-fg',
        )}
        strokeWidth={1}
      />
      <text
        x={node.w / 2}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        className={cn('select-none fill-fg text-callout', root && 'font-semibold')}
      >
        {node.label}
        {node.label !== node.title && <title>{node.title}</title>}
      </text>
      {node.branch && (
        <g
          aria-hidden="true"
          data-toggle
          className="cursor-pointer"
          onClick={() => onToggle(node.id)}
        >
          <circle cx={node.w} cy={cy} r={10} className="fill-panel stroke-border-strong" />
          <path
            d={`M${node.w - 4} ${cy}h8${node.expanded ? '' : `M${node.w} ${cy - 4}v8`}`}
            className="fill-none stroke-fg-muted"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
}

interface CanvasProps {
  layout: MapLayout;
  label: string;
  onFold: (id: string, fold: boolean) => void;
}

/** Drag or scroll to pan; Ctrl/Cmd+scroll, the zoom buttons or Ctrl/Cmd +, -, 0 to zoom. */
function Canvas({ layout, label, onFold }: CanvasProps) {
  const [view, setView] = useState<{ zoom: number; pan: Pan }>({
    zoom: ZOOM_FIT,
    pan: { x: 0, y: 0 },
  });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [focusId, setFocusId] = useState('r');
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: Pan; moved: boolean } | null>(null);

  const fit = Math.min(
    MAX_SCALE,
    (size.width - 2 * MARGIN) / layout.width,
    (size.height - 2 * MARGIN) / layout.height,
  );
  const base = Math.max(MIN_SCALE, fit);
  const drawn = { width: layout.width * base, height: layout.height * base };
  const roomX = size.width - drawn.width;
  const roomY = size.height - drawn.height;
  const active = layout.nodes.some((n) => n.id === focusId) ? focusId : 'r';

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // React's own wheel listener is passive, and Ctrl+scroll needs preventDefault.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = el.getBoundingClientRect();
        const cursor = {
          x: event.clientX - rect.left - rect.width / 2,
          y: event.clientY - rect.top - rect.height / 2,
        };
        const step = Math.min(50, Math.max(-50, event.deltaY));
        setView((v) => {
          const zoom = clampZoom(v.zoom * Math.exp(-step * 0.005));
          return { zoom, pan: zoomAround(v.pan, v.zoom, zoom, cursor) };
        });
      } else {
        setView((v) => ({ ...v, pan: { x: v.pan.x - event.deltaX, y: v.pan.y - event.deltaY } }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onZoom = (zoom: number) =>
    setView((v) =>
      zoom === ZOOM_FIT
        ? { zoom, pan: { x: 0, y: 0 } }
        : { zoom, pan: zoomAround(v.pan, v.zoom, zoom, { x: 0, y: 0 }) },
    );

  /** Pans only when the node is out of sight. */
  const reveal = (id: string) => {
    const node = layout.nodes.find((n) => n.id === id);
    if (!node) return;
    const dx = (roomX > 0 ? roomX / 2 : MARGIN) + (node.x + node.w / 2) * base - size.width / 2;
    const dy = (roomY > 0 ? roomY / 2 : MARGIN) + (node.y + node.h / 2) * base - size.height / 2;
    const x = view.pan.x + dx * view.zoom;
    const y = view.pan.y + dy * view.zoom;
    if (
      Math.abs(x) > size.width / 2 - REVEAL_MARGIN ||
      Math.abs(y) > size.height / 2 - REVEAL_MARGIN
    ) {
      setView({ ...view, pan: { x: -dx * view.zoom, y: -dy * view.zoom } });
    }
  };

  const onTreeKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const id = (event.target as Element).closest('[data-node]')?.getAttribute('data-node');
    const action =
      id && (TREE_KEYS.includes(event.key) || event.key === 'Enter' || event.key === ' ')
        ? navigate(layout, id, TREE_KEYS.includes(event.key) ? (event.key as NavKey) : 'toggle')
        : null;
    if (!action) return;
    event.preventDefault();
    if (action.type === 'focus') {
      setFocusId(action.id);
      stage.current
        ?.querySelector<SVGGElement>(`[data-node="${action.id}"]`)
        ?.focus({ preventScroll: true });
    } else onFold(action.id, action.type === 'collapse');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (event.key === '+' || event.key === '=') onZoom(stepZoom(view.zoom, 1));
    else if (event.key === '-' || event.key === '_') onZoom(stepZoom(view.zoom, -1));
    else if (event.key === '0') onZoom(ZOOM_FIT);
    else return;
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Nodes and the zoom buttons take their own clicks; a capture would swallow them.
    if (event.button !== 0 || (event.target as Element).closest('[data-node], button')) return;
    drag.current = { x: event.clientX, y: event.clientY, pan: view.pan, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.moved = true;
    setView((v) => ({ ...v, pan: { x: start.pan.x + dx, y: start.pan.y + dy } }));
  };

  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  return (
    <div
      ref={stage}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      className="relative h-full cursor-grab touch-none overflow-hidden active:cursor-grabbing"
    >
      <div
        className={cn(
          'absolute inset-0 flex',
          roomX > 0 ? 'justify-center' : 'justify-start pl-4',
          roomY > 0 ? 'items-center' : 'items-start pt-4',
        )}
        style={{ transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})` }}
      >
        <svg
          role="tree"
          aria-label={label}
          width={drawn.width}
          height={drawn.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="shrink-0 overflow-visible"
          onKeyDown={onTreeKey}
        >
          {layout.edges.map(({ from, to }) => {
            const a = byId.get(from);
            const b = byId.get(to);
            return a && b ? <Edge key={to} from={a} to={b} /> : null;
          })}
          {layout.nodes.map((node) => (
            <Node
              key={node.id}
              node={node}
              tabStop={node.id === active}
              onFocus={(id) => {
                setFocusId(id);
                reveal(id);
              }}
              onToggle={(id) => onFold(id, node.expanded)}
            />
          ))}
        </svg>
      </div>
      <ZoomControls
        zoom={view.zoom}
        panned={view.pan.x !== 0 || view.pan.y !== 0}
        onChange={onZoom}
        className="absolute bottom-4 right-4"
      />
    </div>
  );
}

/** A mind map as a drawing (collapsible branches, pan and zoom) or as a nested list. */
export function MindMap({ item }: { item: MapItem }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'map' | 'outline'>('map');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const root = item.data.root;
  const layout = useMemo(() => layoutTree(root, collapsed), [root, collapsed]);

  const fold = (id: string, fold: boolean) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (fold) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b-[0.5px] border-border-subtle px-4 py-2">
        <SegmentedControl
          label={t('notebooks.item.map.view')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'map', label: t('notebooks.item.map.map') },
            { value: 'outline', label: t('notebooks.item.map.outline') },
          ]}
        />
        {mode === 'map' && (
          <p className="min-w-0 text-footnote text-fg-muted">{t('notebooks.item.map.hint')}</p>
        )}
      </div>
      <div className={cn('min-h-0 flex-1', mode === 'outline' && 'overflow-y-auto')}>
        {mode === 'map' ? (
          <Canvas
            layout={layout}
            label={t('notebooks.item.map.label', { title: root.title })}
            onFold={fold}
          />
        ) : (
          <Outline root={root} />
        )}
      </div>
    </div>
  );
}
