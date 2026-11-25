import { describe, expect, it } from 'vitest';
import { nextNode, type NavNode } from './nav';

const nodes: NavNode[] = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 190, y: -40 },
  { id: 'c', x: 195, y: 45 },
  { id: 'd', x: 380, y: 40 },
];
const go = (id: string, key: Parameters<typeof nextNode>[2]) =>
  nextNode(nodes, id, key)?.id ?? null;

describe('nextNode', () => {
  it('goes right to the nearest node of the next column, preferring the same height', () => {
    expect(go('a', 'ArrowRight')).toBe('b');
    expect(go('c', 'ArrowRight')).toBe('d');
    expect(go('b', 'ArrowRight')).toBe('d');
  });

  it('goes left the same way', () => {
    expect(go('d', 'ArrowLeft')).toBe('c');
    expect(go('b', 'ArrowLeft')).toBe('a');
  });

  it('goes up and down inside the column only', () => {
    expect(go('b', 'ArrowDown')).toBe('c');
    expect(go('c', 'ArrowUp')).toBe('b');
    expect(go('a', 'ArrowDown')).toBeNull();
    expect(go('d', 'ArrowUp')).toBeNull();
  });

  it('jumps to the first and last node', () => {
    expect(go('c', 'Home')).toBe('a');
    expect(go('a', 'End')).toBe('d');
  });

  it('stays put when there is nothing there', () => {
    expect(go('a', 'ArrowLeft')).toBeNull();
    expect(nextNode([], 'x', 'Home')).toBeNull();
  });
});
