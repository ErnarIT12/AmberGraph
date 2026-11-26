import { describe, expect, it } from 'vitest';
import { flip, mark, move, newDeck, tally, togglePick } from './flashcards';

describe('deck', () => {
  it('moves one card at a time, stops at the ends and shows the front', () => {
    let deck = flip(newDeck());
    expect(deck.flipped).toBe(true);
    deck = move(deck, 1, 3);
    expect(deck).toMatchObject({ index: 1, flipped: false });
    deck = move(move(deck, 1, 3), 1, 3);
    expect(deck.index).toBe(2);
    expect(move(newDeck(), -1, 3).index).toBe(0);
  });

  it('keeps a flipped card flipped when it cannot move', () => {
    const deck = flip(newDeck());
    expect(move(deck, -1, 3)).toBe(deck);
    expect(move(deck, 1, 1).flipped).toBe(true);
  });

  it('marks cards, replaces a mark and clears one set twice', () => {
    let deck = mark(newDeck(), 'know');
    deck = mark(move(deck, 1, 4), 'again');
    deck = mark(move(deck, 1, 4), 'know');
    expect(tally(deck)).toEqual({ know: 2, again: 1 });
    deck = mark(deck, 'again');
    expect(tally(deck)).toEqual({ know: 1, again: 2 });
    deck = mark(deck, 'again');
    expect(tally(deck)).toEqual({ know: 1, again: 1 });
  });

  it('picks cards to keep, in order, and unpicks them', () => {
    let deck = togglePick(move(newDeck(), 2, 4));
    deck = togglePick(move(deck, -2, 4));
    expect(deck.picked).toEqual([0, 2]);
    deck = togglePick(deck);
    expect(deck.picked).toEqual([2]);
  });
});
