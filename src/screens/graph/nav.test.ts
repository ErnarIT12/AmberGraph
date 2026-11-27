import { describe, expect, it } from 'vitest';
import { nextNode, type NavNode } from './nav';

const nodes: NavNode[] = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 100, y: -20 },
  { id: 'c', x: 90, y: 80 },
  { id: 'd', x: 220, y: 10 },
  { id: 'e', x: -90, y: 5 },
];
const go = (id: string, key: Parameters<typeof nextNode>[2], linked?: string[]) =>
  nextNode(nodes, id, key, new Set(linked))?.id ?? null;

describe('nextNode', () => {
  it('goes to the nearest node in the direction, preferring the straighter one', () => {
    expect(go('a', 'ArrowRight')).toBe('b');
    expect(go('b', 'ArrowRight')).toBe('d');
    expect(go('a', 'ArrowLeft')).toBe('e');
    expect(go('a', 'ArrowDown')).toBe('c');
    expect(go('c', 'ArrowUp')).toBe('b');
  });

  it('ignores nodes behind or far off to the side', () => {
    expect(go('a', 'ArrowUp')).toBeNull();
    expect(go('e', 'ArrowLeft')).toBeNull();
    expect(go('d', 'ArrowRight')).toBeNull();
    expect(go('e', 'ArrowDown')).toBeNull();
  });

  it('follows a link unless something else is much closer', () => {
    expect(go('a', 'ArrowRight', ['d'])).toBe('b');
    expect(go('b', 'ArrowDown', ['c'])).toBe('c');
    const near: NavNode[] = [
      { id: 'o', x: 0, y: 0 },
      { id: 'p', x: 60, y: 0 },
      { id: 'q', x: 90, y: 0 },
    ];
    expect(nextNode(near, 'o', 'ArrowRight', new Set(['q']))?.id).toBe('q');
    expect(nextNode(near, 'o', 'ArrowRight', new Set(['p']))?.id).toBe('p');
  });

  it('jumps to the first and last node', () => {
    expect(go('c', 'Home')).toBe('a');
    expect(go('a', 'End')).toBe('e');
  });

  it('skips nodes stacked exactly on the current one', () => {
    const stacked: NavNode[] = [
      { id: 'a', x: 5, y: 5 },
      { id: 'twin', x: 5, y: 5 },
      { id: 'b', x: 50, y: 5 },
    ];
    expect(nextNode(stacked, 'a', 'ArrowRight')?.id).toBe('b');
    expect(nextNode(stacked, 'a', 'ArrowLeft')).toBeNull();
  });

  it('copes with an unknown node or none', () => {
    expect(go('zzz', 'ArrowLeft')).toBeNull();
    expect(nextNode([], 'x', 'Home')).toBeNull();
  });
});
