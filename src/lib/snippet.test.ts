import { describe, expect, it } from 'vitest';
import { splitSnippet } from './snippet';

describe('splitSnippet', () => {
  it('splits matches from plain text and drops the markers', () => {
    expect(splitSnippet('a ⟦match⟧ b')).toEqual([
      { text: 'a ', match: false },
      { text: 'match', match: true },
      { text: ' b', match: false },
    ]);
  });

  it('handles adjacent matches, Cyrillic and emoji', () => {
    expect(splitSnippet('⟦Привет⟧⟦😀⟧')).toEqual([
      { text: 'Привет', match: true },
      { text: '😀', match: true },
    ]);
  });

  it('tolerates stray and unbalanced markers', () => {
    expect(splitSnippet('x ⟧ y ⟦z')).toEqual([
      { text: 'x  y ', match: false },
      { text: 'z', match: true },
    ]);
    expect(splitSnippet('')).toEqual([]);
  });

  it('keeps markup as plain text', () => {
    expect(splitSnippet('⟦<script>alert(1)</script>⟧')).toEqual([
      { text: '<script>alert(1)</script>', match: true },
    ]);
  });
});
