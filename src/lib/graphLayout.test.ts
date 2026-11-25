import { describe, expect, it } from 'vitest';
import { countCrossings, layoutGraph, type LayoutConcept } from './graphLayout';

const c = (id: string, ...requires: string[]): LayoutConcept => ({ id, requires });
const layerOf = (concepts: LayoutConcept[]) =>
  Object.fromEntries(layoutGraph(concepts).nodes.map((n) => [n.id, n.layer]));

describe('layoutGraph', () => {
  it('handles no concepts and one concept', () => {
    const empty = layoutGraph([]);
    expect(empty.nodes).toEqual([]);
    expect(empty.viewBox.width).toBeGreaterThan(0);
    const one = layoutGraph([c('a')]);
    expect(one.nodes).toHaveLength(1);
    expect(one.unlinked).toEqual(['a']);
    expect(one.bandTitle).not.toBeNull();
  });

  it('puts foundations on the left and layers by the longest chain', () => {
    const concepts = [c('top', 'mid', 'base'), c('mid', 'base'), c('base')];
    expect(layerOf(concepts)).toEqual({ base: 0, mid: 1, top: 2 });
    const layout = layoutGraph(concepts);
    const x = Object.fromEntries(layout.nodes.map((n) => [n.id, n.x]));
    expect(x.base).toBeLessThan(x.mid);
    expect(x.mid).toBeLessThan(x.top);
    expect(layout.edges).toContainEqual({ from: 'base', to: 'top', back: false });
  });

  it('ignores unknown, self and repeated requirements', () => {
    const layout = layoutGraph([c('a', 'a', 'ghost', 'b', 'b'), c('b'), c('a')]);
    expect(layout.edges).toEqual([{ from: 'b', to: 'a', back: false }]);
    expect(layout.nodes).toHaveLength(2);
  });

  it('breaks cycles but still draws every edge', () => {
    const concepts = [c('a', 'c'), c('b', 'a'), c('c', 'b')];
    const layout = layoutGraph(concepts);
    expect(layout.edges).toHaveLength(3);
    expect(layout.edges.filter((e) => e.back)).toHaveLength(1);
    expect(new Set(layout.nodes.map((n) => n.layer)).size).toBe(3);
    expect(layout.unlinked).toEqual([]);
  });

  it('puts concepts without edges in a band below', () => {
    const layout = layoutGraph([c('a'), c('b', 'a'), c('lonely'), c('alone')]);
    expect(layout.unlinked).toEqual(['lonely', 'alone']);
    const byId = Object.fromEntries(layout.nodes.map((n) => [n.id, n]));
    expect(byId.lonely.layer).toBeNull();
    expect(byId.lonely.y).toBeGreaterThan(Math.max(byId.a.y, byId.b.y));
    expect(layout.bandTitle!.y).toBeLessThan(byId.lonely.y);
  });

  it('is deterministic and keeps nodes inside the view box', () => {
    const concepts = [c('a'), c('b', 'a'), c('d', 'a'), c('e', 'b', 'd'), c('x')];
    const first = layoutGraph(concepts);
    expect(layoutGraph(concepts)).toEqual(first);
    const { x, y, width, height } = first.viewBox;
    for (const n of first.nodes) {
      expect(n.x).toBeGreaterThan(x);
      expect(n.x).toBeLessThan(x + width);
      expect(n.y).toBeGreaterThan(y);
      expect(n.y).toBeLessThan(y + height);
    }
  });

  it('orders layers to cut crossings', () => {
    // In input order the three edges cross each other.
    const concepts = [c('p0'), c('p1'), c('p2'), c('q0', 'p2'), c('q1', 'p1'), c('q2', 'p0')];
    expect(countCrossings(layoutGraph(concepts))).toBe(0);
  });

  it('lays out 300 concepts quickly', () => {
    const concepts = Array.from({ length: 300 }, (_, i) =>
      c(`n${i}`, ...(i > 3 ? [`n${i % 40}`, `n${(i * 7) % i}`] : [])),
    );
    const started = performance.now();
    const layout = layoutGraph(concepts);
    expect(performance.now() - started).toBeLessThan(50);
    expect(layout.nodes).toHaveLength(300);
  });
});
