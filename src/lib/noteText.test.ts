import { describe, expect, it } from 'vitest';
import { frontmatterLength, prepareNote } from './noteText';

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
