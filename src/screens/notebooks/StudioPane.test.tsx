import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import { TooltipProvider } from '@/components/ui/Tooltip';
import type { Concept } from '@/lib/api/concepts';
import type { Notebook } from '@/lib/api/notebooks';
import { useConceptsStore } from '@/store/concepts';
import { useSessionStore } from '@/store/session';
import { StudioPane } from './StudioPane';

const NOW = Math.floor(Date.now() / 1000);
const NOTEBOOK: Notebook = {
  id: 'nb',
  title: 'Calculus',
  goal: '',
  exam_date: null,
  sources: ['calc', 'lec'],
  excluded_sources: ['lec'],
  preferences: [],
  notes: '',
  path: 'Notebooks/Calculus',
  created: '2026-11-01T10:00:00Z',
  updated: '2026-11-02T10:00:00Z',
};
const concept = (id: string, note: string): Concept => ({
  id,
  title: id,
  aliases: [],
  definition: '',
  requires: [],
  sources: [{ note, path: `${note}.md`, quote: 'q', start: 0, end: 1 }],
  path: `${id}.md`,
});
const due = (id: string) => ({ id, retrievability: 0.4, due: NOW - 60, reviews: 2 });

const show = () =>
  render(
    <TooltipProvider>
      <StudioPane notebook={NOTEBOOK} onCollapse={() => undefined} />
    </TooltipProvider>,
  );

afterEach(() => {
  useConceptsStore.setState({ concepts: [], memory: {} });
  useSessionStore.getState().close();
});

describe('StudioPane Review tile', () => {
  it('is the last tile, disabled while nothing of this notebook waits', () => {
    show();
    const tiles = screen.getAllByRole('button').filter((b) => b.closest('ul'));
    expect(tiles.map((b) => b.textContent)).toEqual([
      'ENT test',
      'Quiz',
      'Flashcards',
      'Mind map',
      'Study plan',
      'Theory notes',
      'Notes',
      'Review (0)',
    ]);
    expect(screen.getByRole('button', { name: 'Review (0)' })).toBeDisabled();
  });

  it('counts due concepts anchored in the active sources only, and opens the session for them', () => {
    useConceptsStore.setState({
      concepts: [
        concept('a', 'calc'),
        concept('b', 'calc'),
        concept('c', 'lec'),
        concept('d', 'x'),
      ],
      memory: { a: due('a'), b: due('b'), c: due('c'), d: due('d') },
    });
    show();
    const tile = screen.getByRole('button', { name: 'Review (2)' });
    expect(tile).toBeEnabled();
    fireEvent.click(tile);
    expect(useSessionStore.getState()).toMatchObject({ scope: ['a', 'b'], status: 'idle' });
  });

  it('labels a notebook with only new concepts "N new" and enables it', () => {
    useConceptsStore.setState({
      concepts: [concept('a', 'calc'), concept('b', 'calc')],
      memory: {},
    });
    show();
    expect(screen.getByRole('button', { name: 'Review (2 new)' })).toBeEnabled();
  });

  it('does not restart a session that is already open', () => {
    useConceptsStore.setState({ concepts: [concept('a', 'calc')], memory: { a: due('a') } });
    useSessionStore.getState().open(['a']);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Review (1)' }));
    expect(useSessionStore.getState().scope).toEqual(['a']);
  });

  it('follows the concepts as they load', () => {
    show();
    act(() =>
      useConceptsStore.setState({ concepts: [concept('a', 'calc')], memory: { a: due('a') } }),
    );
    expect(screen.getByRole('button', { name: 'Review (1)' })).toBeEnabled();
  });
});
