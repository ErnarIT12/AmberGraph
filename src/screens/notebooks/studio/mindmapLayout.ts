import type { MindNode } from '@/lib/api/studio';

export const NODE_H = 32;
export const ROW_GAP = 12;
export const COL_GAP = 56;
export const PADDING = 24;
const LABEL_MAX = 28;
const CHAR_W = 7;
const NODE_PAD = 28;

export interface MapNode {
  /** Path from the root: "r", "r.0", "r.0.2". */
  id: string;
  title: string;
  /** What is drawn: the title cut to fit. */
  label: string;
  depth: number;
  parent: string | null;
  /** Ids of the children that are drawn. */
  children: string[];
  /** The node has children, drawn or folded away. */
  branch: boolean;
  expanded: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapLayout {
  /** Visible nodes in reading order (parents before children): also the arrow-key order. */
  nodes: MapNode[];
  edges: Array<{ from: string; to: string }>;
  width: number;
  height: number;
}

export function labelOf(title: string): string {
  const chars = [...title];
  return chars.length <= LABEL_MAX
    ? title
    : `${chars
        .slice(0, LABEL_MAX - 1)
        .join('')
        .trimEnd()}…`;
}

const widthOf = (label: string) => [...label].length * CHAR_W + NODE_PAD;

/**
 * A tree laid out left to right: the root on the left, one column per depth, leaves stacked and
 * every parent centred beside its children. `collapsed` lists the ids whose children are hidden.
 */
export function layoutTree(root: MindNode, collapsed: ReadonlySet<string>): MapLayout {
  const nodes: MapNode[] = [];
  let nextRow = 0;

  const place = (node: MindNode, id: string, depth: number, parent: string | null): MapNode => {
    const kids = node.children ?? [];
    const expanded = !collapsed.has(id);
    const label = labelOf(node.title);
    const placed: MapNode = {
      id,
      title: node.title,
      label,
      depth,
      parent,
      children: [],
      branch: kids.length > 0,
      expanded,
      x: 0,
      y: 0,
      w: widthOf(label),
      h: NODE_H,
    };
    nodes.push(placed);
    if (kids.length > 0 && expanded) {
      const children = kids.map((kid, i) => place(kid, `${id}.${i}`, depth + 1, id));
      placed.children = children.map((c) => c.id);
      placed.y = ((children[0]?.y ?? 0) + (children[children.length - 1]?.y ?? 0)) / 2;
    } else {
      placed.y = PADDING + nextRow++ * (NODE_H + ROW_GAP);
    }
    return placed;
  };
  place(root, 'r', 0, null);

  const widest: number[] = [];
  for (const n of nodes) widest[n.depth] = Math.max(widest[n.depth] ?? 0, n.w);
  const left: number[] = [];
  let x = PADDING;
  for (const [depth, w] of widest.entries()) {
    left[depth] = x;
    x += w + COL_GAP;
  }
  for (const n of nodes) n.x = left[n.depth] ?? PADDING;

  return {
    nodes,
    edges: nodes.flatMap((n) => n.children.map((to) => ({ from: n.id, to }))),
    width: x - COL_GAP + PADDING,
    height: PADDING * 2 + nextRow * (NODE_H + ROW_GAP) - ROW_GAP,
  };
}

export type NavKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';
export type NavAction =
  { type: 'focus'; id: string } | { type: 'expand' | 'collapse'; id: string } | null;

/** What a tree key does from the node `id`, the way a tree view behaves. */
export function navigate(layout: MapLayout, id: string, key: NavKey | 'toggle'): NavAction {
  const { nodes } = layout;
  const index = nodes.findIndex((n) => n.id === id);
  const node = nodes[index];
  if (!node) return null;
  const focus = (target: MapNode | undefined): NavAction =>
    target ? { type: 'focus', id: target.id } : null;
  switch (key) {
    case 'ArrowDown':
      return focus(nodes[index + 1]);
    case 'ArrowUp':
      return focus(nodes[index - 1]);
    case 'Home':
      return focus(nodes[0]);
    case 'End':
      return focus(nodes[nodes.length - 1]);
    case 'ArrowRight':
      if (node.branch && !node.expanded) return { type: 'expand', id };
      return focus(nodes.find((n) => n.id === node.children[0]));
    case 'ArrowLeft':
      if (node.branch && node.expanded) return { type: 'collapse', id };
      return focus(nodes.find((n) => n.id === node.parent));
    case 'toggle':
      return node.branch ? { type: node.expanded ? 'collapse' : 'expand', id } : null;
  }
}
