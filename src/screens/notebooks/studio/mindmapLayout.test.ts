import { describe, expect, it } from 'vitest';
import type { MindNode } from '@/lib/api/studio';
import { COL_GAP, NODE_H, labelOf, layoutTree, navigate, ROW_GAP } from './mindmapLayout';

const TREE: MindNode = {
  title: 'Calculus',
  children: [
    { title: 'Limits', children: [{ title: 'One-sided' }, { title: 'At infinity' }] },
    { title: 'Derivatives' },
    { title: 'Integrals', children: [{ title: 'Riemann sums' }] },
  ],
};

const none = new Set<string>();
const byId = (layout: ReturnType<typeof layoutTree>, id: string) =>
  layout.nodes.find((n) => n.id === id);

describe('layoutTree', () => {
  it('puts the root on the left and each depth in its own column', () => {
    const layout = layoutTree(TREE, none);
    expect(layout.nodes.map((n) => n.id)).toEqual([
      'r',
      'r.0',
      'r.0.0',
      'r.0.1',
      'r.1',
      'r.2',
      'r.2.0',
    ]);
    const root = byId(layout, 'r');
    const limits = byId(layout, 'r.0');
    expect(root?.x).toBeLessThan(limits?.x ?? 0);
    expect((limits?.x ?? 0) - ((root?.x ?? 0) + (root?.w ?? 0))).toBe(COL_GAP);
    expect(byId(layout, 'r.0.0')?.x).toBe(byId(layout, 'r.0.1')?.x);
  });

  it('stacks leaves and centres a parent beside its children', () => {
    const layout = layoutTree(TREE, none);
    const [a, b] = [byId(layout, 'r.0.0'), byId(layout, 'r.0.1')];
    expect((b?.y ?? 0) - (a?.y ?? 0)).toBe(NODE_H + ROW_GAP);
    expect(byId(layout, 'r.0')?.y).toBe(((a?.y ?? 0) + (b?.y ?? 0)) / 2);
    const ys = layout.nodes.filter((n) => n.children.length === 0).map((n) => n.y);
    expect(new Set(ys).size).toBe(ys.length);
    expect(layout.height).toBeGreaterThan(Math.max(...ys) + NODE_H);
  });

  it('hides the children of a collapsed node and keeps the branch flag', () => {
    const layout = layoutTree(TREE, new Set(['r.0']));
    expect(layout.nodes.map((n) => n.id)).not.toContain('r.0.0');
    const limits = byId(layout, 'r.0');
    expect(limits).toMatchObject({ branch: true, expanded: false, children: [] });
    expect(layout.edges).toContainEqual({ from: 'r', to: 'r.0' });
    expect(layout.edges.some((e) => e.from === 'r.0')).toBe(false);
  });

  it('draws a lone root', () => {
    const layout = layoutTree({ title: 'Only' }, none);
    expect(layout.nodes).toHaveLength(1);
    expect(layout.edges).toEqual([]);
    expect(layout.width).toBeGreaterThan(0);
  });

  it('cuts long titles but keeps them whole in the node', () => {
    const title = 'The fundamental theorem of calculus connects both';
    const label = labelOf(title);
    expect([...label].length).toBeLessThanOrEqual(28);
    expect(label.endsWith('…')).toBe(true);
    expect(labelOf('Short')).toBe('Short');
    expect(byId(layoutTree({ title }, none), 'r')?.title).toBe(title);
  });
});

describe('navigate', () => {
  const layout = layoutTree(TREE, new Set(['r.2']));

  it('moves through the visible nodes in reading order', () => {
    expect(navigate(layout, 'r', 'ArrowDown')).toEqual({ type: 'focus', id: 'r.0' });
    expect(navigate(layout, 'r.0.1', 'ArrowDown')).toEqual({ type: 'focus', id: 'r.1' });
    expect(navigate(layout, 'r', 'ArrowUp')).toBeNull();
    expect(navigate(layout, 'r.1', 'End')).toEqual({ type: 'focus', id: 'r.2' });
    expect(navigate(layout, 'r.1', 'Home')).toEqual({ type: 'focus', id: 'r' });
  });

  it('right opens a folded branch, then enters it; left folds, then leaves it', () => {
    expect(navigate(layout, 'r.2', 'ArrowRight')).toEqual({ type: 'expand', id: 'r.2' });
    expect(navigate(layout, 'r.0', 'ArrowRight')).toEqual({ type: 'focus', id: 'r.0.0' });
    expect(navigate(layout, 'r.1', 'ArrowRight')).toBeNull();
    expect(navigate(layout, 'r.0', 'ArrowLeft')).toEqual({ type: 'collapse', id: 'r.0' });
    expect(navigate(layout, 'r.1', 'ArrowLeft')).toEqual({ type: 'focus', id: 'r' });
    expect(navigate(layout, 'r', 'ArrowLeft')).toEqual({ type: 'collapse', id: 'r' });
  });

  it('toggles branches only', () => {
    expect(navigate(layout, 'r.2', 'toggle')).toEqual({ type: 'expand', id: 'r.2' });
    expect(navigate(layout, 'r.0', 'toggle')).toEqual({ type: 'collapse', id: 'r.0' });
    expect(navigate(layout, 'r.1', 'toggle')).toBeNull();
    expect(navigate(layout, 'missing', 'toggle')).toBeNull();
  });
});
