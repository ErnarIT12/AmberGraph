import { useEffect, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import type { ViewBox } from '@/lib/graphLayout';

export interface Point {
  x: number;
  y: number;
}

export interface ForceNodeInput extends Point {
  id: string;
  /** Room the node and its label take: neighbours are kept this far away. */
  radius: number;
}

export interface ForceLinkInput {
  from: string;
  to: string;
}

export interface ForceOptions {
  /** Strength with which nodes push each other away. */
  repulsion: number;
  /** Resting length of a link, in graph units. */
  linkDistance: number;
  /** How hard links pull their ends to that length, 0..1. */
  linkStrength: number;
  /** Overrides `prefers-reduced-motion` (tests). */
  reducedMotion?: boolean;
}

export const DEFAULT_FORCE: Readonly<ForceOptions> = {
  repulsion: 260,
  linkDistance: 110,
  linkStrength: 0.5,
};

/** Ticks a graph of up to this many nodes is warmed up with; larger ones get fewer, down to the floor. */
const WARM_TICKS = 300;
const WARM_FLOOR = 60;
/** Time one animation frame may spend on warming up, in ms. */
const FRAME_BUDGET = 8;
/** Alpha a rebuild starts at when its nodes already have places. */
const KEPT_HEAT = 0.3;
/** Reduced motion: slider events closer together than this are settled once. */
const SETTLE_DELAY = 150;

/** Ticks to warm up a layout of `count` nodes: 300 up to 300 nodes, fewer beyond (never below 60). */
export const warmTicks = (count: number) =>
  Math.max(WARM_FLOOR, Math.ceil(WARM_TICKS * Math.min(1, WARM_TICKS / Math.max(1, count))));
/** Alpha a live change (a slider, a dropped node) heats the simulation up to. */
const REHEAT = 0.5;
const DRAG_HEAT = 0.3;
/** Pulls strays (nodes without links) back towards the middle. */
const GRAVITY = 0.04;

interface SimNode extends SimulationNodeDatum {
  x: number;
  y: number;
  id: string;
  radius: number;
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The simulation behind the graph, without React: see `useForceLayout`. */
export interface ForceEngine {
  /** Where every node is; a new map after each frame. Seeds until `ready`. */
  readonly positions: ReadonlyMap<string, Point>;
  /** The warm-up (run in animation-frame chunks) has finished and `positions` are settled. */
  readonly ready: boolean;
  /** The box around all nodes (and their room), with `pad` around it. */
  bounds: (pad?: number) => ViewBox;
  /** Applies new settings and radii; a change makes the neighbours spring. */
  update: (nodes: readonly ForceNodeInput[], options: ForceOptions) => void;
  dragStart: (id: string, at: Point) => void;
  dragMove: (id: string, at: Point) => void;
  dragEnd: (id: string) => void;
  /** (Re)starts a warm-up that `destroy` interrupted, as React StrictMode does with effects. */
  start: () => void;
  /** Calls `listener` after every frame; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
  /** Stops animating; the engine is not used afterwards. */
  destroy: () => void;
}

const settingsKey = (nodes: readonly ForceNodeInput[], o: ForceOptions) =>
  `${o.repulsion}|${o.linkDistance}|${o.linkStrength}|${nodes.map((n) => Math.round(n.radius)).join()}`;

/**
 * Builds a simulation and warms it up in animation-frame chunks (`ready` says when it is done and
 * listeners are called). Nodes already placed in `previous` keep their place and start at a low
 * heat, the rest start at their seeded position. Reduced motion renders once at the end, and
 * settings changes then settle after a short pause instead of animating.
 */
export function createForceEngine(
  inputs: readonly ForceNodeInput[],
  links: readonly ForceLinkInput[],
  options: ForceOptions,
  previous: ReadonlyMap<string, Point> = new Map(),
): ForceEngine {
  const reduced = () => options.reducedMotion ?? prefersReducedMotion();
  let current = options;
  const nodes: SimNode[] = inputs.map((n) => ({
    ...(previous.get(n.id) ?? n),
    id: n.id,
    radius: n.radius,
  }));
  const known = new Set(nodes.map((n) => n.id));
  const edges: SimulationLinkDatum<SimNode>[] = links
    .filter((l) => l.from !== l.to && known.has(l.from) && known.has(l.to))
    .map((l) => ({ source: l.from, target: l.to }));

  const link = forceLink<SimNode, SimulationLinkDatum<SimNode>>(edges).id((n) => n.id);
  const charge = forceManyBody<SimNode>();
  const collide = forceCollide<SimNode>((n) => n.radius);
  const sim: Simulation<SimNode, SimulationLinkDatum<SimNode>> = forceSimulation(nodes)
    .stop()
    .force('link', link)
    .force('charge', charge)
    .force('center', forceCenter(0, 0))
    .force('x', forceX<SimNode>(0).strength(GRAVITY))
    .force('y', forceY<SimNode>(0).strength(GRAVITY))
    .force('collide', collide);
  const apply = () => {
    link.distance(current.linkDistance).strength(current.linkStrength);
    charge.strength(-current.repulsion);
  };
  apply();

  const listeners = new Set<() => void>();
  let positions: ReadonlyMap<string, Point> = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
  let ready = false;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dragging = 0;
  let key = settingsKey(inputs, options);

  const publish = () => {
    positions = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
    listeners.forEach((l) => l());
  };
  /** Animated decay: one tick per frame while hot or dragging. */
  const frame = () => {
    raf = 0;
    sim.tick();
    publish();
    if (sim.alpha() > sim.alphaMin() || dragging > 0) raf = requestAnimationFrame(frame);
  };
  /**
   * Ticks in chunks of FRAME_BUDGET ms, one chunk per frame, until the simulation has cooled (or
   * `limit` ticks), then publishes once.
   */
  const settle = (limit: number, done: () => void) => {
    cancelAnimationFrame(raf);
    let left = limit;
    const chunk = () => {
      raf = 0;
      const start = performance.now();
      while (left > 0 && sim.alpha() > sim.alphaMin()) {
        sim.tick();
        left -= 1;
        if (performance.now() - start >= FRAME_BUDGET) break;
      }
      if (left > 0 && sim.alpha() > sim.alphaMin()) {
        raf = requestAnimationFrame(chunk);
        return;
      }
      sim.alpha(0);
      done();
      publish();
    };
    raf = requestAnimationFrame(chunk);
  };
  const heat = (alpha: number) => {
    if (!ready) return; // the warm-up reads the new settings as it goes
    sim.alpha(Math.max(sim.alpha(), alpha));
    if (!reduced()) {
      if (!raf) raf = requestAnimationFrame(frame);
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => settle(Infinity, () => undefined), SETTLE_DELAY);
  };

  // Warm up so that the decay ends after `ticks` ticks whatever the size.
  const ticks = warmTicks(nodes.length);
  const heatAtStart = previous.size > 0 ? KEPT_HEAT : 1;
  const defaultDecay = sim.alphaDecay();
  const warm = () => {
    sim.alpha(heatAtStart).alphaDecay(1 - Math.pow(sim.alphaMin() / heatAtStart, 1 / ticks));
    settle(ticks + 1, () => {
      sim.alphaDecay(defaultDecay);
      ready = true;
    });
  };
  warm();

  const byId = (id: string) => nodes.find((n) => n.id === id);

  return {
    get positions() {
      return positions;
    },
    get ready() {
      return ready;
    },
    bounds(pad = 60) {
      if (nodes.length === 0) return { x: 0, y: 0, width: 420, height: 290 };
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const n of nodes) {
        x0 = Math.min(x0, n.x - n.radius);
        y0 = Math.min(y0, n.y - n.radius);
        x1 = Math.max(x1, n.x + n.radius);
        y1 = Math.max(y1, n.y + n.radius);
      }
      return { x: x0 - pad, y: y0 - pad, width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad };
    },
    update(next, nextOptions) {
      current = nextOptions;
      const radius = new Map(next.map((n) => [n.id, n.radius]));
      for (const n of nodes) n.radius = radius.get(n.id) ?? n.radius;
      collide.radius((n) => n.radius);
      apply();
      const nextKey = settingsKey(next, nextOptions);
      if (nextKey === key) return;
      key = nextKey;
      heat(REHEAT);
    },
    dragStart(id, at) {
      const n = byId(id);
      if (!n) return;
      n.fx = at.x;
      n.fy = at.y;
      if (reduced() || !ready) return;
      dragging += 1;
      sim.alphaTarget(DRAG_HEAT);
      heat(DRAG_HEAT);
    },
    dragMove(id, at) {
      const n = byId(id);
      if (!n) return;
      n.fx = at.x;
      n.fy = at.y;
      if (reduced()) {
        // No inertia: the node follows the pointer and the others stay where they are.
        n.x = at.x;
        n.y = at.y;
        publish();
      }
    },
    dragEnd(id) {
      const n = byId(id);
      if (!n) return;
      n.fx = null;
      n.fy = null;
      if (reduced()) return;
      dragging = Math.max(0, dragging - 1);
      if (dragging === 0) sim.alphaTarget(0);
    },
    start() {
      if (!ready && !raf) warm();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      raf = 0;
      sim.stop();
      listeners.clear();
    },
  };
}

interface UseForceLayout {
  /** Where every node is now. */
  positions: ReadonlyMap<string, Point>;
  /** The first layout is still being computed: positions are seeds, hide or fade the nodes. */
  settling: boolean;
  /** The box around the nodes as they are now (read it when fitting, not every frame); stable per layout. */
  bounds: ForceEngine['bounds'];
  drag: Pick<ForceEngine, 'dragStart' | 'dragMove' | 'dragEnd'>;
}

const topology = (nodes: readonly ForceNodeInput[], links: readonly ForceLinkInput[]) =>
  `${nodes.map((n) => n.id).join('\u0000')}\u0001${links.map((l) => `${l.from}>${l.to}`).join('\u0000')}`;

/**
 * d3-force on the concept graph. The layout is computed in animation-frame chunks (seeded from
 * the positions in `nodes`) while `settling` is true; links or nodes changing rebuilds it but
 * the nodes that stay start where they were. Settings changes and drags animate the settling,
 * unless the user prefers reduced motion: then it settles after a pause and a dragged node
 * carries no inertia.
 */
export function useForceLayout(
  nodes: readonly ForceNodeInput[],
  links: readonly ForceLinkInput[],
  options: ForceOptions,
): UseForceLayout {
  const key = topology(nodes, links);
  const [built, setBuilt] = useState(() => ({
    key,
    engine: createForceEngine(nodes, links, options),
  }));
  const [, setFrame] = useState(0);

  let { engine } = built;
  if (built.key !== key) {
    // Same ids keep their place; the old engine is stopped by the effect below.
    engine = createForceEngine(
      nodes,
      links,
      options,
      built.engine.ready ? built.engine.positions : undefined,
    );
    setBuilt({ key, engine });
  }

  useEffect(() => {
    engine.start();
    const off = engine.subscribe(() => setFrame((n) => n + 1));
    return () => {
      off();
      engine.destroy();
    };
  }, [engine]);

  const { repulsion, linkDistance, linkStrength, reducedMotion } = options;
  useEffect(() => {
    engine.update(nodes, { repulsion, linkDistance, linkStrength, reducedMotion });
  }, [engine, nodes, repulsion, linkDistance, linkStrength, reducedMotion]);

  return {
    positions: engine.positions,
    settling: !engine.ready,
    bounds: engine.bounds,
    drag: engine,
  };
}
