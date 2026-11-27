import type { MemoryLevel } from '@/lib/memory';
import { memoryLevel } from '@/lib/memory';

/** Static demo data for the memory graph preview. Fixed positions, no layout engine. */
export interface DemoNode {
  id: string;
  x: number;
  y: number;
  /** FSRS retrievability 0..1, or null for a concept not studied yet. */
  retention: number | null;
}

/** ViewBox of the demo graph: x, y, width, height. */
export const GRAPH_VIEWBOX = { x: -40, y: 20, width: 840, height: 580 } as const;

export const DEMO_NODES: readonly DemoNode[] = [
  { id: 'neuron', x: 150, y: 250, retention: 0.96 },
  { id: 'weights', x: 270, y: 150, retention: 0.91 },
  { id: 'activation', x: 270, y: 350, retention: 0.84 },
  { id: 'layers', x: 400, y: 250, retention: 0.78 },
  { id: 'loss', x: 530, y: 150, retention: 0.72 },
  { id: 'gradient', x: 540, y: 350, retention: 0.64 },
  { id: 'backprop', x: 400, y: 450, retention: 0.46 },
  { id: 'optimizer', x: 680, y: 250, retention: 0.58 },
  { id: 'lr', x: 690, y: 400, retention: 0.38 },
  { id: 'overfitting', x: 660, y: 100, retention: 0.52 },
  { id: 'regularization', x: 480, y: 60, retention: null },
  { id: 'dataset', x: 120, y: 110, retention: 0.88 },
  { id: 'embedding', x: 130, y: 400, retention: null },
  { id: 'attention', x: 250, y: 470, retention: null },
];

export const DEMO_EDGES: ReadonlyArray<readonly [string, string]> = [
  ['neuron', 'weights'],
  ['neuron', 'activation'],
  ['weights', 'layers'],
  ['activation', 'layers'],
  ['layers', 'loss'],
  ['layers', 'gradient'],
  ['loss', 'gradient'],
  ['gradient', 'backprop'],
  ['layers', 'backprop'],
  ['gradient', 'optimizer'],
  ['optimizer', 'lr'],
  ['loss', 'overfitting'],
  ['overfitting', 'regularization'],
  ['loss', 'regularization'],
  ['dataset', 'weights'],
  ['dataset', 'neuron'],
  ['neuron', 'embedding'],
  ['embedding', 'attention'],
  ['layers', 'attention'],
];

/** Node radius by memory level: stronger memories are drawn larger. */
export const NODE_RADIUS: Record<MemoryLevel, number> = {
  strong: 17,
  good: 15,
  fading: 13,
  weak: 11,
  new: 9,
};

/** Radius of a node that is not coloured by memory: one size for all. */
export const NEUTRAL_RADIUS = 10;

/** Radius of a node; sized by memory level only when it is coloured by it. */
export const nodeRadius = (level: MemoryLevel, memoryColour: boolean) =>
  memoryColour ? NODE_RADIUS[level] : NEUTRAL_RADIUS;

export function levelOf(node: DemoNode): MemoryLevel {
  return memoryLevel(node.retention);
}
