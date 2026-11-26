export type Mark = 'know' | 'again';

/** Where the student is in a deck. All of it lasts for the session only; `kept` is saved elsewhere. */
export interface Deck {
  index: number;
  flipped: boolean;
  marks: Readonly<Record<number, Mark>>;
  /** Cards chosen to become concepts, not yet added. */
  picked: readonly number[];
}

export const newDeck = (): Deck => ({ index: 0, flipped: false, marks: {}, picked: [] });

/** Moves by `delta` cards and stops at the ends; the new card shows its front. */
export function move(deck: Deck, delta: number, total: number): Deck {
  const index = Math.min(Math.max(0, total - 1), Math.max(0, deck.index + delta));
  return index === deck.index ? deck : { ...deck, index, flipped: false };
}

export const flip = (deck: Deck): Deck => ({ ...deck, flipped: !deck.flipped });

/** Marking the same way again clears the mark. */
export function mark(deck: Deck, value: Mark): Deck {
  const marks = { ...deck.marks };
  if (marks[deck.index] === value) delete marks[deck.index];
  else marks[deck.index] = value;
  return { ...deck, marks };
}

export function togglePick(deck: Deck): Deck {
  const picked = deck.picked.includes(deck.index)
    ? deck.picked.filter((i) => i !== deck.index)
    : [...deck.picked, deck.index].sort((a, b) => a - b);
  return { ...deck, picked };
}

export function tally(deck: Deck): { know: number; again: number } {
  const values = Object.values(deck.marks);
  return {
    know: values.filter((m) => m === 'know').length,
    again: values.filter((m) => m === 'again').length,
  };
}
