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

/** Nodes this close in x count as one column (a layer, or a column of the unlinked band). */
const COLUMN = 48;

/**
 * The node a navigation key moves to, or null when there is none. `nodes` are in reading order
 * (layer by layer). Left and right go to the nearest node in the neighbouring columns, preferring
 * the one at the same height; up and down stay in the column; Home and End jump to the ends.
 */
export function nextNode(nodes: readonly NavNode[], id: string, key: NavKey): NavNode | null {
  if (key === 'Home') return nodes[0] ?? null;
  if (key === 'End') return nodes[nodes.length - 1] ?? null;
  const from = nodes.find((n) => n.id === id);
  if (!from) return null;
  let best: NavNode | null = null;
  let bestScore = Infinity;
  for (const n of nodes) {
    const dx = n.x - from.x;
    const dy = n.y - from.y;
    let score: number;
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      const ahead = key === 'ArrowRight' ? dx > COLUMN : dx < -COLUMN;
      if (!ahead) continue;
      score = Math.abs(dx) + 2 * Math.abs(dy);
    } else {
      const ahead = key === 'ArrowDown' ? dy > 0 : dy < 0;
      if (!ahead || Math.abs(dx) > COLUMN) continue;
      score = Math.abs(dy);
    }
    if (score < bestScore) {
      best = n;
      bestScore = score;
    }
  }
  return best;
}
