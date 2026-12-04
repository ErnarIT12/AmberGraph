import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import type { Source } from '@/lib/api/notebooks';
import { MAX_NOTES, MAX_TOPIC, appendNote, noteEntry, topicOf } from './noteEntry';

const source = (n: number, title: string): Source => ({
  n,
  document_id: 'd',
  title,
  quote: 'q',
  start_utf16: 0,
  end_utf16: 1,
});

const t = i18n.getFixedT('en');

describe('noteEntry', () => {
  it('writes a dated heading with the first line of the question, the answer and the sources', () => {
    expect(
      noteEntry(
        'Nov 27',
        'What is a limit?\nPlease be brief',
        'A value [1] and more [2].',
        [source(1, 'Calc'), source(2, 'Lecture')],
        t,
      ),
    ).toBe(
      '\n\n## Nov 27 — What is a limit?\n\nA value [1] and more [2].\n\nSources: [1] Calc; [2] Lecture',
    );
  });

  it('names the pages of a cited book, as its tooltip does', () => {
    const sources = [
      { ...source(1, 'Physics'), page: 44, page_end: 45 },
      { ...source(2, 'Algebra'), page: 7, page_end: 7 },
    ];
    expect(noteEntry('Nov 27', 'Q', 'A [1] [2].', sources, t)).toContain(
      'Sources: [1] Physics, pp. 44–45; [2] Algebra, p. 7',
    );
  });

  it('has no Sources line without sources, and drops preference tags', () => {
    expect(noteEntry('Nov 27', 'Q', 'Answer\n<preference>short</preference>', [], t)).toBe(
      '\n\n## Nov 27 — Q\n\nAnswer',
    );
  });
});

describe('appendNote', () => {
  it('appends to the notes', () => {
    expect(appendNote('old', '\n\nnew')).toBe('old\n\nnew');
  });

  it('refuses what would pass the limit', () => {
    expect(appendNote('x'.repeat(MAX_NOTES), 'y')).toBeNull();
    expect(appendNote('x'.repeat(MAX_NOTES - 1), 'y')).toHaveLength(MAX_NOTES);
  });
});

describe('topicOf', () => {
  it('flattens lines and stops at the topic limit', () => {
    expect(topicOf('  a\n\n b  ')).toBe('a b');
    expect(topicOf('x'.repeat(500))).toHaveLength(MAX_TOPIC);
  });
});
