import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';
import type { ViewBox } from '@/lib/graphLayout';
import { GraphLegend } from './GraphLegend';
import { ZoomControls } from './ZoomControls';
import { panToPoint, ZOOM_FIT, type Pan } from './zoom';

/** Detail panel width (320) plus the 16px insets around it. */
export const PANEL_SPACE = 352;
const EDGE_MARGIN = 24;

interface GraphCanvasProps {
  viewBox: ViewBox;
  /** Where each node is, to bring it into view. */
  points: ReadonlyMap<string, { x: number; y: number }>;
  /** A new object asks the canvas to centre that node. */
  reveal?: { id: string } | null;
  /** The detail panel covers the right edge. */
  panelOpen?: boolean;
  /** A quiet note at the top left. */
  note?: string;
  children: ReactNode;
}

/** Full-bleed canvas: drag to pan, floating glass legend and zoom controls. */
export function GraphCanvas({
  viewBox,
  points,
  reveal = null,
  panelOpen = false,
  note,
  children,
}: GraphCanvasProps) {
  const [zoom, setZoom] = useState(ZOOM_FIT);
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: Pan } | null>(null);
  const handled = useRef<object | null>(null);

  const centreOn = useCallback(
    (id: string) => {
      const el = stage.current;
      const point = points.get(id);
      if (!el || !point) return;
      const canvas = { width: el.offsetWidth, height: el.offsetHeight };
      setPan(panToPoint(point, viewBox, canvas, zoom, PANEL_SPACE));
    },
    [points, viewBox, zoom],
  );

  useEffect(() => {
    if (!reveal || handled.current === reveal) return;
    handled.current = reveal;
    centreOn(reveal.id);
  }, [reveal, centreOn]);

  const fit = (next: number) => {
    setZoom(next);
    if (next === ZOOM_FIT) setPan({ x: 0, y: 0 });
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[data-concept-id]')) return;
    drag.current = { x: event.clientX, y: event.clientY, pan };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (start) {
      setPan({
        x: start.pan.x + event.clientX - start.x,
        y: start.pan.y + event.clientY - start.y,
      });
    }
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  // Tabbing to a node that is off screen brings it into view instead of scrolling the clip.
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const node = (event.target as Element).closest('[data-concept-id]');
    const el = stage.current;
    if (!node || !el) return;
    const a = node.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const free = panelOpen ? PANEL_SPACE : 0;
    const inside =
      a.left >= b.left + EDGE_MARGIN &&
      a.right <= b.right - EDGE_MARGIN - free &&
      a.top >= b.top + EDGE_MARGIN &&
      a.bottom <= b.bottom - EDGE_MARGIN;
    if (!inside) centreOn(node.getAttribute('data-concept-id') ?? '');
  };

  return (
    <div className="relative h-full bg-panel bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[24px_24px]">
      <div className="absolute inset-0 pt-(--toolbar-h)">
        <div
          ref={stage}
          className={cn(
            'size-full touch-none overflow-hidden',
            dragging ? 'cursor-grabbing' : 'cursor-grab',
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onFocus={onFocus}
          onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
        >
          <div
            className={cn(
              'size-full',
              !dragging && 'transition-transform duration-280 ease-spring',
            )}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {children}
          </div>
        </div>
      </div>
      {note && (
        <p className="absolute left-4 top-[calc(var(--toolbar-h)+0.5rem)] max-w-72 text-footnote text-fg-muted">
          {note}
        </p>
      )}
      <GraphLegend className="absolute bottom-4 left-4" />
      <ZoomControls
        zoom={zoom}
        panned={pan.x !== 0 || pan.y !== 0}
        onChange={fit}
        className={cn(
          'absolute bottom-4 transition-[right] duration-280 ease-spring',
          panelOpen ? 'right-90' : 'right-4',
        )}
      />
    </div>
  );
}
