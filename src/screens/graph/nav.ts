export interface NavNode {
  id: string;
  x: number;
  y: number;
}

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export const NAV_KEYS: readonly string[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
];

const DIRECTION = {
  ArrowRight: 0,
  ArrowDown: Math.PI / 2,
  ArrowLeft: Math.PI,
  ArrowUp: -Math.PI / 2,
} as const;

/** A node counts as "in that direction" within this angle of it. */
const CONE = Math.PI / 3;
/** A linked node looks this much closer than it is, so arrows follow the links first. */
const LINKED_BIAS = 0.6;

/** Smallest absolute difference between two angles. */
const spread = (a: number, b: number) => {
  const turn = Math.abs(a - b) % (2 * Math.PI);
  return turn > Math.PI ? 2 * Math.PI - turn : turn;
};

/**
 * The node a navigation key moves to, or null when there is none. Arrows go to the nearest node
 * within 60 degrees of that direction; one that is linked to the current node (`linked`) wins
 * unless another is much closer, and an off-axis node costs more than one straight ahead.
 * Home and End jump to the first and last of `nodes`.
 */
export function nextNode(
  nodes: readonly NavNode[],
  id: string,
  key: NavKey,
  linked: ReadonlySet<string> = new Set(),
): NavNode | null {
  if (key === 'Home') return nodes[0] ?? null;
  if (key === 'End') return nodes[nodes.length - 1] ?? null;
  const from = nodes.find((n) => n.id === id);
  if (!from) return null;
  let best: NavNode | null = null;
  let bestScore = Infinity;
  for (const n of nodes) {
    const distance = Math.hypot(n.x - from.x, n.y - from.y);
    if (n.id === id || distance === 0) continue; // stacked nodes have no direction
    const off = spread(Math.atan2(n.y - from.y, n.x - from.x), DIRECTION[key]);
    if (off > CONE) continue;
    const score = distance * (1 + off) * (linked.has(n.id) ? LINKED_BIAS : 1);
    if (score < bestScore) {
      best = n;
      bestScore = score;
    }
  }
  return best;
}
