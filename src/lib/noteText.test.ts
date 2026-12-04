import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import {
  frontmatterLength,
  pagesLabel,
  prepareNote,
  segmentNote,
  titleWithPages,
  type NoteMark,
  type TextRange,
} from './noteText';

const FM = '---\nid: abc\ntitle: Заметка\n---\n';

describe('frontmatterLength', () => {
  it('is 0 without frontmatter', () => {
    expect(frontmatterLength('Just text\n---\nmore')).toBe(0);
    expect(frontmatterLength('')).toBe(0);
  });

  it('counts the whole block including the closing line', () => {
    expect(frontmatterLength(`${FM}Body`)).toBe(FM.length);
  });

  it('counts UTF-16 code units, not characters', () => {
    const header = '---\ntitle: Қазақша 😀\n---\n';
    expect(header.length).toBeGreaterThan([...header].length);
    expect(frontmatterLength(`${header}x`)).toBe(header.length);
  });

  it('handles CRLF and trailing spaces on delimiters', () => {
    const header = '---\r\nid: 1\r\n---  \r\n';
    expect(frontmatterLength(`${header}Body`)).toBe(header.length);
  });

  it('ignores an unterminated block', () => {
    expect(frontmatterLength('---\nid: 1\nno end')).toBe(0);
  });
});

describe('prepareNote', () => {
  it('returns the text unchanged when there is no frontmatter', () => {
    const view = prepareNote('Hello world', { start: 6, end: 11 });
    expect(view.body).toBe('Hello world');
    expect(view.range).toEqual({ start: 6, end: 11 });
    expect(view.body.slice(view.range!.start, view.range!.end)).toBe('world');
  });

  it('hides frontmatter and shifts the citation', () => {
    const text = `${FM}Привет, мир`;
    const start = text.indexOf('мир');
    const view = prepareNote(text, { start, end: start + 3 });
    expect(view.body).toBe('Привет, мир');
    expect(view.body.slice(view.range!.start, view.range!.end)).toBe('мир');
  });

  it('keeps surrogate pairs intact', () => {
    const text = `${FM}Hi 😀 there 🎓 end`;
    const start = text.indexOf('🎓');
    const view = prepareNote(text, { start, end: start + '🎓 end'.length });
    expect(view.body.slice(view.range!.start, view.range!.end)).toBe('🎓 end');
  });

  it('keeps offsets exact with CRLF line endings', () => {
    const text = '---\r\nid: 1\r\n---\r\nline one\r\nline two';
    const start = text.indexOf('line two');
    const view = prepareNote(text, { start, end: text.length });
    expect(view.body).toBe('line one\r\nline two');
    expect(view.body.slice(view.range!.start, view.range!.end)).toBe('line two');
  });

  it('clamps a citation that starts inside the frontmatter', () => {
    const view = prepareNote(`${FM}Body`, { start: 4, end: FM.length + 2 });
    expect(view.range).toEqual({ start: 0, end: 2 });
  });

  it('drops empty and out-of-range citations', () => {
    expect(prepareNote(`${FM}Body`, { start: 2, end: 6 }).range).toBeNull();
    expect(prepareNote('abc', { start: 5, end: 9 }).range).toBeNull();
    expect(prepareNote('abc', null).range).toBeNull();
  });
});

describe('segmentNote', () => {
  const texts = (text: string, marks: NoteMark[], citation: TextRange | null = null) =>
    segmentNote(prepareNote(text, citation), marks).map((s) =>
      'page' in s ? ['page', s.page] : [s.text, s.markId, s.citation],
    );

  it('returns the whole body as one plain segment without marks', () => {
    expect(texts('Hello', [])).toEqual([['Hello', null, false]]);
    expect(texts('', [])).toEqual([]);
  });

  it('splits around marks and shifts them past the frontmatter', () => {
    const text = `${FM}one two three`;
    const at = text.indexOf('two');
    expect(texts(text, [{ id: 'a', start: at, end: at + 3 }])).toEqual([
      ['one ', null, false],
      ['two', 'a', false],
      [' three', null, false],
    ]);
  });

  it('sorts marks and clips overlaps so the earlier one keeps the shared text', () => {
    expect(
      texts('abcdefghij', [
        { id: 'late', start: 4, end: 9 },
        { id: 'early', start: 1, end: 6 },
        { id: 'inside', start: 2, end: 3 },
      ]),
    ).toEqual([
      ['a', null, false],
      ['bcdef', 'early', false],
      ['ghi', 'late', false],
      ['j', null, false],
    ]);
  });

  it('drops empty and out-of-range marks and clamps the rest to the body', () => {
    expect(
      texts('abc', [
        { id: 'empty', start: 1, end: 1 },
        { id: 'gone', start: 8, end: 9 },
        { id: 'edge', start: 2, end: 20 },
      ]),
    ).toEqual([
      ['ab', null, false],
      ['c', 'edge', false],
    ]);
  });

  it('lets the citation win and splits a mark that spans it', () => {
    expect(
      texts(
        'abcdefghij',
        [
          { id: 'wide', start: 1, end: 9 },
          { id: 'covered', start: 4, end: 5 },
        ],
        { start: 3, end: 6 },
      ),
    ).toEqual([
      ['a', null, false],
      ['bc', 'wide', false],
      ['def', null, true],
      ['ghi', 'wide', false],
      ['j', null, false],
    ]);
  });

  it('keeps surrogate pairs and CRLF intact', () => {
    const text = 'a 😀 b\r\nline';
    const start = text.indexOf('😀');
    expect(texts(text, [{ id: 'e', start, end: start + 2 }])[1]).toEqual(['😀', 'e', false]);
    expect(
      segmentNote(prepareNote(text, null), [])
        .map((s) => ('page' in s ? '' : s.text))
        .join(''),
    ).toBe(text);
  });
});

describe('page markers', () => {
  const ID = '00000000-0000-4000-8000-000000000007';
  const book = (body: string, kind = 'pdf', id = ID) =>
    `---\nid: ${id}\ntitle: Физика\nsource_sha256: x\nimported_at: 0\nkind: ${kind}\n---\n${body}`;
  const shown = (text: string, citation: TextRange | null = null, marks: NoteMark[] = []) =>
    segmentNote(prepareNote(text, citation), marks).map((s) =>
      'page' in s ? s.page : s.citation ? `[${s.text}]` : s.markId ? `{${s.text}}` : s.text,
    );
  const range = (text: string, from: string, to: string): TextRange => ({
    start: text.indexOf(from),
    end: text.indexOf(to) + to.length,
  });

  it('are shown as pages, never as comments', () => {
    const text = book('<!-- page 44 -->\none\n<!-- page 45 -->\ntwo\n');
    expect(shown(text)).toEqual([44, 'one\n', 45, 'two\n']);
    expect(shown(book('  <!-- page 7 -->  \r\nx\r\n<!-- page 8 -->', 'epub'))).toEqual([
      7,
      'x\r\n',
      8,
    ]);
  });

  it('leave the cited passage and concept marks exact on both sides of a break', () => {
    const text = book('<!-- page 44 -->\nbefore light in\n<!-- page 45 -->\nvacuum after\n');
    const cited = range(text, 'light', 'vacuum');
    expect(shown(text, cited)).toEqual([44, 'before ', '[light in\n]', 45, '[vacuum]', ' after\n']);
    expect(shown(text, null, [{ id: 'a', ...cited }])).toEqual([
      44,
      'before ',
      '{light in\n}',
      45,
      '{vacuum}',
      ' after\n',
    ]);
    // A passage that starts a page does not take the page line with it.
    expect(shown(text, range(text, 'vacuum', 'after'))).toEqual([
      44,
      'before light in\n',
      45,
      '[vacuum after]',
      '\n',
    ]);
  });

  it('hide a line that was edited and names no page, and every number once they run backwards', () => {
    expect(shown(book('<!-- page iv -->\none\n<!-- page 0 -->\n<!-- page 2 -->\ntwo'))).toEqual([
      'one\n',
      2,
      'two',
    ]);
    expect(shown(book('<!-- page 9 -->\none\n<!-- page 3 -->\ntwo'))).toEqual(['one\n', 'two']);
  });

  it('are read only in an imported PDF or EPUB', () => {
    const comment = 'text\n<!-- page 3 -->\n';
    for (const text of [
      comment,
      `---\nkind: pdf\n---\n${comment}`,
      book(comment, 'web'),
      book(comment, 'md'),
      book(comment, 'pdf', 'abc'),
      book(comment).replace('title: Физика\n', ''),
      book(comment).replace('title: Физика', 'title:'),
      book(comment).replace('imported_at: 0', 'imported_at: 2026-12-03'),
      book(comment).replace('kind: pdf', 'kind:pdf'),
    ]) {
      expect(shown(text).join('')).toBe(prepareNote(text, null).body);
    }
    expect(shown(book(comment, 'pdf', `'${ID.replaceAll('-', '')}'`))).toEqual(['text\n', 3]);
    // A line that only mentions a marker, or that the import set off, stays text.
    const mentions = ['see <!-- page 3 -->', '\\<!-- page 4 -->', '<!-- page break here -->'].join(
      '\n',
    );
    expect(shown(book(mentions))).toEqual([mentions]);
  });
});

describe('pagesLabel', () => {
  it.each([
    ['en', 'p. 45', 'pp. 45–46'],
    ['ru', 'с. 45', 'с. 45–46'],
    ['kk', '45-бет', '45–46-беттер'],
  ])('names one page and a range in %s', (language, one, range) => {
    const t = i18n.getFixedT(language);
    expect(pagesLabel(t, { page: 45, page_end: 45 })).toBe(one);
    expect(pagesLabel(t, { page: 45, page_end: 46 })).toBe(range);
    expect(titleWithPages(t, 'Physics 10', { page: 45 })).toBe(`Physics 10, ${one}`);
  });

  it('names the page that is known, and nothing without one', () => {
    const t = i18n.getFixedT('en');
    expect(pagesLabel(t, { page_end: 3 })).toBe('p. 3');
    expect(pagesLabel(t, { page: 7 })).toBe('p. 7');
    expect(pagesLabel(t, {})).toBeNull();
    expect(titleWithPages(t, 'Notes', {})).toBe('Notes');
  });
});
