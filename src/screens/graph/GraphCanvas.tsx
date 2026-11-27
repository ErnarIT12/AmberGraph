import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';
import type { ViewBox } from '@/lib/graphLayout';
import { GraphLegend } from './GraphLegend';
import { ZoomControls } from './ZoomControls';
import {
  clampZoom,
  fitScale,
  panToPoint,
  screenPoint,
  stepZoom,
  ZOOM_FIT,
  zoomAround,
  type Pan,
} from './zoom';

/** Below this window width the detail panel is 280px instead of 320 (see `ConceptPanel`). */
const PANEL_BREAKPOINT = 1100;
/** Below this canvas width the legend is a chip. */
const LEGEND_BREAKPOINT = 1000;
/** Bottom row kept free for the zoom capsule and the labels of the lowest nodes. */
const BOTTOM_SPACE = 80;
/** Room for the half of a node label (about 65px) that pokes out sideways: 32 here, 32 more beside an overlay. */
const LABEL_PAD = 32;
/** Legend card (208px) plus its 16px inset. */
const LEGEND_SPACE = 224;
/** Panel insets: 16px from the edge and 16px of air beside it. */
const PANEL_GAP = 32;
const REVEAL_MARGIN = 40;
/** Zoom at which a crowded graph labels every node. */
const LABEL_ALL_ZOOM = 1.4;

/** Width of the detail panel at this window width. */
export const panelWidth = () => (window.innerWidth < PANEL_BREAKPOINT ? 280 : 320);

interface View {
  zoom: number;
  pan: Pan;
}

interface GraphCanvasProps {
  viewBox: ViewBox;
  /** Where each node is, to bring it into view. */
  points: ReadonlyMap<string, { x: number; y: number }>;
  /** A new object asks the canvas to bring that node into view. */
  reveal?: { id: string } | null;
  /** The detail panel covers the right edge. */
  panelOpen?: boolean;
  /** Quiet notes at the top left. */
  notices?: ReactNode;
  /** A click on the empty background. */
  onBackgroundClick?: () => void;
  /** Fit was asked for: the owner may measure the nodes again and pass a fresh `viewBox`. */
  onFit?: () => void;
  /** Show the memory legend (off while nodes are not coloured by memory). */
  legend?: boolean;
  /** Renders the graph; `unit` is graph units per screen px, `labelAll` asks for every label. */
  children: (scale: { unit: number; labelAll: boolean }) => ReactNode;
}

/**
 * Full-bleed canvas. The graph is fitted into the free area (not under the legend, zoom capsule
 * or panel). Drag or scroll to pan, pinch or Ctrl/Cmd+scroll to zoom, Ctrl/Cmd +, - and 0 too.
 */
export function GraphCanvas({
  viewBox,
  points,
  reveal = null,
  panelOpen = false,
  notices,
  onBackgroundClick,
  onFit,
  legend = true,
  children,
}: GraphCanvasProps) {
  const [view, setView] = useState<View>({ zoom: ZOOM_FIT, pan: { x: 0, y: 0 } });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [gesture, setGesture] = useState(false);
  const [legendChoice, setLegendChoice] = useState<{ forced: boolean; open: boolean } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: Pan; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const handled = useRef<object | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);

  // Panel open or a narrow canvas collapses the legend to a chip; a click on it overrides that.
  const forced = panelOpen || size.width < LEGEND_BREAKPOINT;
  const legendOpen = legend && (legendChoice?.forced === forced ? legendChoice.open : !forced);
  const inset = {
    left: LABEL_PAD + (legendOpen && !forced ? LEGEND_SPACE + LABEL_PAD : 0),
    right: LABEL_PAD + (panelOpen ? panelWidth() + PANEL_GAP + LABEL_PAD : 0),
    bottom: BOTTOM_SPACE,
  };
  const box = {
    width: Math.max(1, size.width - inset.left - inset.right),
    height: Math.max(1, size.height - inset.bottom),
  };
  const unit = 1 / (fitScale(viewBox, box) * view.zoom);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** Pans only when the node is out of the free area, so a fitted graph stays put. */
  const bringIntoView = (id: string) => {
    const point = points.get(id);
    if (!point) return;
    const at = screenPoint(point, viewBox, box, view.zoom, view.pan);
    const hidden =
      at.x < REVEAL_MARGIN ||
      at.y < REVEAL_MARGIN ||
      at.x > box.width - REVEAL_MARGIN ||
      at.y > box.height - REVEAL_MARGIN;
    if (hidden) setView({ zoom: view.zoom, pan: panToPoint(point, viewBox, box, view.zoom) });
  };
  // The reveal effect runs only for a new request (or the first measure) yet needs the latest view.
  const bringRef = useRef(bringIntoView);
  useLayoutEffect(() => {
    bringRef.current = bringIntoView;
  });

  useEffect(() => {
    if (!reveal || handled.current === reveal || size.width === 0) return;
    handled.current = reveal;
    bringRef.current(reveal.id);
  }, [reveal, size.width]);

  // React's own wheel listener is passive, and pinch and Ctrl+scroll need preventDefault.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setGesture(true);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => setGesture(false), 150);
      if (event.ctrlKey || event.metaKey) {
        const rect = el.getBoundingClientRect();
        const cursor = {
          x: event.clientX - rect.left - inset.left - box.width / 2,
          y: event.clientY - rect.top - box.height / 2,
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
  }, [inset.left, box.width, box.height]);

  const onZoom = (zoom: number) => {
    if (zoom === ZOOM_FIT) onFit?.();
    setView((v) =>
      zoom === ZOOM_FIT
        ? { zoom, pan: { x: 0, y: 0 } }
        : { zoom, pan: zoomAround(v.pan, v.zoom, zoom, { x: 0, y: 0 }) },
    );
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
    if (event.button !== 0 || (event.target as Element).closest('[data-concept-id]')) return;
    dragged.current = false;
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
    setGesture(true);
    setView((v) => ({ ...v, pan: { x: start.pan.x + dx, y: start.pan.y + dy } }));
  };
  const endDrag = () => {
    dragged.current = drag.current?.moved ?? false;
    drag.current = null;
    setGesture(false);
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('[data-concept-id]')) return;
    // A drag ends in a click on the background; it is not a deselect.
    if (dragged.current) dragged.current = false;
    else onBackgroundClick?.();
  };

  // Tabbing or arrowing to a node that is off screen brings it into view instead of scrolling the clip.
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const id = (event.target as Element)
      .closest('[data-concept-id]')
      ?.getAttribute('data-concept-id');
    if (id) bringIntoView(id);
  };

  return (
    <div
      className="relative h-full bg-panel bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[24px_24px]"
      onKeyDown={onKeyDown}
    >
      <div className="absolute inset-0">
        <div
          ref={stage}
          tabIndex={-1}
          className={cn(
            'relative size-full touch-none overflow-hidden outline-none',
            gesture ? 'cursor-grabbing' : 'cursor-grab',
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={onClick}
          onFocus={onFocus}
          onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
        >
          {size.width > 0 && (
            <div
              className="absolute top-0"
              style={{ left: inset.left, right: inset.right, bottom: inset.bottom }}
            >
              <div
                className={cn(
                  'size-full',
                  !gesture && 'transition-transform duration-280 ease-spring',
                )}
                style={{
                  transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})`,
                }}
              >
                {children({ unit, labelAll: view.zoom >= LABEL_ALL_ZOOM })}
              </div>
            </div>
          )}
        </div>
      </div>
      {notices && <div className="absolute left-4 top-4 max-w-72">{notices}</div>}
      {legend && (
        <GraphLegend
          expanded={legendOpen}
          onToggle={() => setLegendChoice({ forced, open: !legendOpen })}
          className="absolute bottom-4 left-4"
        />
      )}
      <ZoomControls
        zoom={view.zoom}
        panned={view.pan.x !== 0 || view.pan.y !== 0 || !!onFit}
        onChange={onZoom}
        className="absolute bottom-4 transition-[right] duration-280 ease-spring"
        style={{ right: panelOpen ? panelWidth() + PANEL_GAP : 16 }}
      />
    </div>
  );
}
