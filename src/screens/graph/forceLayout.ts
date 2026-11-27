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

/** Ticks run before the first paint; at d3's default decay the simulation has settled by then. */
export const WARM_TICKS = 300;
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
  /** Where every node is; a new map after each frame. */
  readonly positions: ReadonlyMap<string, Point>;
  /** The box around all nodes (and their room), with `pad` around it. */
  bounds: (pad?: number) => ViewBox;
  /** Applies new settings and radii; a change makes the neighbours spring. */
  update: (nodes: readonly ForceNodeInput[], options: ForceOptions) => void;
  dragStart: (id: string, at: Point) => void;
  dragMove: (id: string, at: Point) => void;
  dragEnd: (id: string) => void;
  /** Calls `listener` after every frame; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
  /** Stops animating; the engine is not used afterwards. */
  destroy: () => void;
}

const settingsKey = (nodes: readonly ForceNodeInput[], o: ForceOptions) =>
  `${o.repulsion}|${o.linkDistance}|${o.linkStrength}|${nodes.map((n) => Math.round(n.radius)).join()}`;

/**
 * Builds and warms up a simulation. Nodes already placed in `previous` keep their place, the
 * rest start at their seeded position. Under reduced motion every change converges at once.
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
  let positions: ReadonlyMap<string, Point> = new Map();
  let raf = 0;
  let dragging = 0;
  let key = settingsKey(inputs, options);

  const publish = () => {
    positions = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
    listeners.forEach((l) => l());
  };
  const converge = () => {
    while (sim.alpha() > sim.alphaMin()) sim.tick();
  };
  const frame = () => {
    raf = 0;
    sim.tick();
    publish();
    if (sim.alpha() > sim.alphaMin() || dragging > 0) raf = requestAnimationFrame(frame);
  };
  /** Settles at once under reduced motion, otherwise animates the decay. */
  const heat = (alpha: number) => {
    sim.alpha(Math.max(sim.alpha(), alpha));
    if (reduced()) {
      converge();
      publish();
    } else if (!raf) raf = requestAnimationFrame(frame);
  };

  sim.alpha(1).tick(WARM_TICKS);
  converge();
  sim.alpha(0);
  publish();

  const byId = (id: string) => nodes.find((n) => n.id === id);

  return {
    get positions() {
      return positions;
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
      if (reduced()) return;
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
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    destroy() {
      cancelAnimationFrame(raf);
      raf = 0;
      sim.stop();
      listeners.clear();
    },
  };
}

interface UseForceLayout {
  /** Where every node is now. */
  positions: ReadonlyMap<string, Point>;
  /** The box around the nodes as they are now (read it when fitting, not every frame); stable per layout. */
  bounds: ForceEngine['bounds'];
  drag: Pick<ForceEngine, 'dragStart' | 'dragMove' | 'dragEnd'>;
}

const topology = (nodes: readonly ForceNodeInput[], links: readonly ForceLinkInput[]) =>
  `${nodes.map((n) => n.id).join('\u0000')}\u0001${links.map((l) => `${l.from}>${l.to}`).join('\u0000')}`;

/**
 * d3-force on the concept graph. The layout is computed before the first paint (seeded from the
 * positions in `nodes`); links or nodes changing rebuilds it but keeps the nodes that stay where
 * they were. Settings changes and drags animate the settling, unless the user prefers reduced
 * motion: then it converges at once and a dragged node carries no inertia.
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
    engine = createForceEngine(nodes, links, options, built.engine.positions);
    setBuilt({ key, engine });
  }

  useEffect(() => {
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

  return { positions: engine.positions, bounds: engine.bounds, drag: engine };
}
