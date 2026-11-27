/** Layered layout of the concept graph: foundations on the left, one column per prerequisite depth. */

export interface LayoutConcept {
  id: string;
  /** Ids of the concepts to understand first. Unknown ids are ignored. */
  requires: string[];
}

export interface GraphEdge {
  /** The prerequisite. */
  from: string;
  to: string;
  /** Closes a cycle: drawn, but ignored when choosing layers. */
  back: boolean;
}

export interface LaidNode {
  id: string;
  x: number;
  y: number;
  /** Prerequisite depth, 0 for foundations; null in the "Not linked yet" band. */
  layer: number | null;
}

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphLayout {
  /** Layer by layer, in on-screen order, then the unlinked ones. Also the Tab order. */
  nodes: LaidNode[];
  edges: GraphEdge[];
  /** Concept ids per layer, in on-screen order. */
  layers: string[][];
  unlinked: string[];
  /** Where the title of the unlinked band goes (left aligned), null without a band. */
  bandTitle: { x: number; y: number } | null;
  viewBox: ViewBox;
}

export const LAYER_GAP = 190;
export const ROW_GAP = 84;
const PADDING = 90;
const MIN_WIDTH = 420;
const MIN_HEIGHT = 290;
const SWEEPS = 4;

/** FNV-1a, mapped to -1..1: a stable jitter per id. */
function hash(id: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 2001) / 1000 - 1;
}

const jitter = (id: string) => ({ dx: hash(id, 1) * 10, dy: hash(id, 2) * 12 });

/** Appends `value` to the list stored under `key`. */
export function push<V>(map: Map<string, V[]>, key: string, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Marks the edges that close a cycle (depth-first from the first concept, in input order). */
function markBackEdges(ids: string[], out: Map<string, GraphEdge[]>) {
  const state = new Map<string, 'open' | 'done'>();
  for (const root of ids) {
    if (state.has(root)) continue;
    state.set(root, 'open');
    const stack: Array<{ id: string; next: number }> = [{ id: root, next: 0 }];
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const edges = out.get(top.id) ?? [];
      if (top.next >= edges.length) {
        state.set(top.id, 'done');
        stack.pop();
        continue;
      }
      const edge = edges[top.next++];
      const seen = state.get(edge.to);
      if (seen === 'open') edge.back = true;
      else if (!seen) {
        state.set(edge.to, 'open');
        stack.push({ id: edge.to, next: 0 });
      }
    }
  }
}

/** Longest prerequisite chain to each concept, ignoring back edges (Kahn's algorithm). */
function layerOf(ids: string[], edges: GraphEdge[]): Map<string, number> {
  const layer = new Map(ids.map((id) => [id, 0]));
  const waiting = new Map(ids.map((id) => [id, 0]));
  const out = new Map<string, string[]>();
  for (const e of edges) {
    if (e.back) continue;
    waiting.set(e.to, (waiting.get(e.to) ?? 0) + 1);
    push(out, e.from, e.to);
  }
  const queue = ids.filter((id) => waiting.get(id) === 0);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const next of out.get(id) ?? []) {
      layer.set(next, Math.max(layer.get(next) ?? 0, (layer.get(id) ?? 0) + 1));
      const left = (waiting.get(next) ?? 1) - 1;
      waiting.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  return layer;
}

/** Reorders each layer by the mean position of its neighbours, sweeping right then left. */
function reduceCrossings(layers: string[][], edges: GraphEdge[]) {
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const e of edges) {
    push(preds, e.to, e.from);
    push(succs, e.from, e.to);
  }
  // Layers are centred, so a position is the offset from the middle of its own layer.
  const pos = new Map<string, number>();
  const place = (layer: string[]) =>
    layer.forEach((id, i) => pos.set(id, i - (layer.length - 1) / 2));
  layers.forEach(place);

  const sweep = (index: number, neighbours: Map<string, string[]>) => {
    const keyed = layers[index].map((id) => {
      const near = neighbours.get(id) ?? [];
      const mean = near.length
        ? near.reduce((sum, n) => sum + (pos.get(n) ?? 0), 0) / near.length
        : (pos.get(id) ?? 0);
      return { id, mean };
    });
    keyed.sort((a, b) => a.mean - b.mean); // stable: ties keep their order
    layers[index] = keyed.map((k) => k.id);
    place(layers[index]);
  };

  for (let round = 0; round < SWEEPS; round++) {
    for (let i = 1; i < layers.length; i++) sweep(i, preds);
    for (let i = layers.length - 2; i >= 0; i--) sweep(i, succs);
  }
}

/** Crossings between edges of neighbouring layers; for tests and tuning. */
export function countCrossings(layout: GraphLayout): number {
  const y = new Map(layout.nodes.map((n) => [n.id, n.y]));
  const layer = new Map(layout.nodes.map((n) => [n.id, n.layer]));
  const adjacent = layout.edges.filter(
    (e) => !e.back && layer.get(e.to) === (layer.get(e.from) ?? -9) + 1,
  );
  let count = 0;
  for (let i = 0; i < adjacent.length; i++) {
    for (let j = i + 1; j < adjacent.length; j++) {
      const a = adjacent[i];
      const b = adjacent[j];
      if (layer.get(a.from) !== layer.get(b.from)) continue;
      const left = (y.get(a.from) ?? 0) - (y.get(b.from) ?? 0);
      const right = (y.get(a.to) ?? 0) - (y.get(b.to) ?? 0);
      if (left * right < 0) count++;
    }
  }
  return count;
}

export function layoutGraph(concepts: LayoutConcept[]): GraphLayout {
  const ids: string[] = [];
  const known = new Set<string>();
  for (const c of concepts) {
    if (!known.has(c.id)) {
      known.add(c.id);
      ids.push(c.id);
    }
  }

  const edges: GraphEdge[] = [];
  const out = new Map<string, GraphEdge[]>();
  const seenEdge = new Set<string>();
  for (const c of concepts) {
    for (const from of c.requires) {
      const key = `${from}\n${c.id}`;
      if (from === c.id || !known.has(from) || seenEdge.has(key)) continue;
      seenEdge.add(key);
      const edge = { from, to: c.id, back: false };
      edges.push(edge);
      push(out, from, edge);
    }
  }
  markBackEdges(ids, out);

  const linked = new Set(edges.flatMap((e) => [e.from, e.to]));
  const depth = layerOf(ids, edges);
  const layers: string[][] = [];
  for (const id of ids) {
    if (!linked.has(id)) continue;
    const d = depth.get(id) ?? 0;
    while (layers.length <= d) layers.push([]);
    layers[d].push(id);
  }
  reduceCrossings(layers, edges);

  const nodes: LaidNode[] = [];
  layers.forEach((layer, l) =>
    layer.forEach((id, i) => {
      const { dx, dy } = jitter(id);
      nodes.push({
        id,
        layer: l,
        x: l * LAYER_GAP + dx,
        y: (i - (layer.length - 1) / 2) * ROW_GAP + dy,
      });
    }),
  );

  const unlinked = ids.filter((id) => !linked.has(id));
  const layered = nodes.length;
  const bottom = layered ? Math.max(...nodes.map((n) => n.y)) : -ROW_GAP;
  const centre = (Math.max(layers.length, 1) - 1) * (LAYER_GAP / 2);
  const cols = Math.min(
    unlinked.length,
    Math.max(layers.length, Math.ceil(Math.sqrt(unlinked.length * 2))),
  );
  const rowsTop = bottom + (layered ? 150 : ROW_GAP);
  for (const [i, id] of unlinked.entries()) {
    const { dx, dy } = jitter(id);
    nodes.push({
      id,
      layer: null,
      x: centre + ((i % cols) - (cols - 1) / 2) * LAYER_GAP + dx,
      y: rowsTop + Math.floor(i / cols) * ROW_GAP + dy,
    });
  }
  const bandTitle = unlinked.length
    ? { x: centre - ((cols - 1) / 2) * LAYER_GAP - 30, y: rowsTop - 54 }
    : null;

  return { nodes, edges, layers, unlinked, bandTitle, viewBox: boxOf(nodes, bandTitle) };
}

function boxOf(nodes: LaidNode[], title: { x: number; y: number } | null): ViewBox {
  const xs = nodes.map((n) => n.x).concat(title ? [title.x] : []);
  const ys = nodes.map((n) => n.y).concat(title ? [title.y] : []);
  if (xs.length === 0) return { x: 0, y: 0, width: MIN_WIDTH, height: MIN_HEIGHT };
  const minX = Math.min(...xs) - PADDING;
  const minY = Math.min(...ys) - PADDING;
  const width = Math.max(Math.max(...xs) + PADDING - minX, MIN_WIDTH);
  const height = Math.max(Math.max(...ys) + PADDING - minY, MIN_HEIGHT);
  const spanX = Math.max(...xs) + PADDING - minX;
  const spanY = Math.max(...ys) + PADDING - minY;
  // Small graphs sit in the middle; the canvas scales them up to MAX_FIT.
  return { x: minX - (width - spanX) / 2, y: minY - (height - spanY) / 2, width, height };
}
