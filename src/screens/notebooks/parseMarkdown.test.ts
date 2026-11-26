import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, stripPreferences } from './parseMarkdown';

describe('parseInline', () => {
  it('finds bold, italic, code and citations', () => {
    expect(parseInline('a **b** *c* `d` [2]')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'strong', children: [{ type: 'text', text: 'b' }] },
      { type: 'text', text: ' ' },
      { type: 'em', children: [{ type: 'text', text: 'c' }] },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'd' },
      { type: 'text', text: ' ' },
      { type: 'cite', numbers: [2] },
    ]);
  });

  it('reads grouped citations and citations inside bold', () => {
    expect(parseInline('see [1, 3]')).toContainEqual({ type: 'cite', numbers: [1, 3] });
    expect(parseInline('**term [2]**')).toEqual([
      {
        type: 'strong',
        children: [
          { type: 'text', text: 'term ' },
          { type: 'cite', numbers: [2] },
        ],
      },
    ]);
  });

  it('keeps a citation-like text inside code and leaves prose brackets alone', () => {
    expect(parseInline('`a[1]`')).toEqual([{ type: 'code', text: 'a[1]' }]);
    expect(parseInline('[x] and [1a]')).toEqual([{ type: 'text', text: '[x] and [1a]' }]);
  });

  it('does not treat multiplication or an unclosed marker as emphasis', () => {
    expect(parseInline('2 * 3 * 4')).toEqual([{ type: 'text', text: '2 * 3 * 4' }]);
    expect(parseInline('**still typ')).toEqual([{ type: 'text', text: '**still typ' }]);
  });
});

describe('parseMarkdown', () => {
  it('splits paragraphs, headings, lists and quotes', () => {
    const blocks = parseMarkdown(
      '# Plan\nFirst line\nsecond line\n\n- one\n- two\n  more\n\n1. a\n\n2. b\n\n> note',
    );
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'quote']);
    expect(blocks[2]).toMatchObject({ ordered: false });
    expect((blocks[2] as { items: unknown[] }).items).toHaveLength(2);
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect((blocks[3] as { items: unknown[] }).items).toHaveLength(2);
  });

  it('keeps code fences verbatim, also while the fence is still open', () => {
    expect(parseMarkdown('```py\nx = [1]\n**no**\n```\nafter')).toEqual([
      { type: 'code', text: 'x = [1]\n**no**' },
      { type: 'paragraph', children: [{ type: 'text', text: 'after' }] },
    ]);
    expect(parseMarkdown('```\nunfinished')).toEqual([{ type: 'code', text: 'unfinished' }]);
  });

  it('treats HTML as plain text', () => {
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', text: '<script>alert(1)</script>' }] },
    ]);
  });
});

describe('stripPreferences', () => {
  it('removes finished, unfinished and half-typed preference notes', () => {
    expect(stripPreferences('Ok.\n<preference>short sessions</preference>')).toBe('Ok.');
    expect(stripPreferences('Ok.\n<preference>short ses')).toBe('Ok.');
    expect(stripPreferences('Ok. <prefer')).toBe('Ok.');
    expect(stripPreferences('a < b and c')).toBe('a < b and c');
  });
});
