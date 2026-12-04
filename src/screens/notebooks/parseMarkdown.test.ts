import { describe, expect, it } from 'vitest';
import citationCases from '../../../src-tauri/src/tutor/citation_cases.json';
import { parseInline, parseMarkdown, stripPreferences, type Inline } from './parseMarkdown';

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
      { type: 'cite', numbers: [2], raw: '[2]' },
    ]);
  });

  it('reads grouped citations and citations inside bold', () => {
    expect(parseInline('see [1, 3]')).toContainEqual({
      type: 'cite',
      numbers: [1, 3],
      raw: '[1, 3]',
    });
    expect(parseInline('**term [2]**')).toEqual([
      {
        type: 'strong',
        children: [
          { type: 'text', text: 'term ' },
          { type: 'cite', numbers: [2], raw: '[2]' },
        ],
      },
    ]);
  });

  it('keeps a citation group as it was written', () => {
    expect(parseInline('[01, 02] and [1,2] and [3 ,\n4]')).toEqual([
      { type: 'cite', numbers: [1, 2], raw: '[01, 02]' },
      { type: 'text', text: ' and ' },
      { type: 'cite', numbers: [1, 2], raw: '[1,2]' },
      { type: 'text', text: ' and ' },
      { type: 'cite', numbers: [3, 4], raw: '[3 ,\n4]' },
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

/** The numbers the app shows as chips, for sources 1 to 9: what the backend keeps sources for. */
function chips(markdown: string): number[] {
  const found = new Set<number>();
  const read = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (node.type === 'cite') node.numbers.forEach((n) => found.add(n));
      else if (node.type === 'strong' || node.type === 'em') read(node.children);
    }
  };
  for (const block of parseMarkdown(markdown)) {
    if (block.type === 'list') block.items.forEach(read);
    else if (block.type === 'table')
      [block.header, ...block.rows].forEach((row) => row.forEach(read));
    else if (block.type !== 'code' && block.type !== 'math') read(block.children);
  }
  return [...found].filter((n) => n >= 1 && n <= 9).sort((a, b) => a - b);
}

describe('citations', () => {
  // The cases are shared with src-tauri/src/tutor/tests_citations.rs: the backend saves the
  // sources of exactly the citations the app shows as chips.
  it.each(citationCases)('are shown for $text', ({ text, cited }) => {
    expect(chips(text)).toEqual(cited);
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

  it('keeps the number an ordered list starts at', () => {
    expect(parseMarkdown('3. third\n4. fourth')[0]).toMatchObject({ ordered: true, start: 3 });
    expect(parseMarkdown('0) zero')[0]).toMatchObject({ start: 0 });
    expect(parseMarkdown('1. first')[0]).not.toHaveProperty('start');
    expect(parseMarkdown('- bullet')[0]).not.toHaveProperty('start');
  });

  it('keeps code fences verbatim, also while the fence is still open', () => {
    expect(parseMarkdown('```py\nx = [1]\n**no**\n```\nafter')).toEqual([
      { type: 'code', text: 'x = [1]\n**no**', lang: 'py' },
      { type: 'paragraph', children: [{ type: 'text', text: 'after' }] },
    ]);
    expect(parseMarkdown('```\nunfinished')).toEqual([
      { type: 'code', text: 'unfinished', lang: '' },
    ]);
  });

  it('treats HTML as plain text', () => {
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', text: '<script>alert(1)</script>' }] },
    ]);
  });
});

const m = (text: string) => ({ type: 'math', text });
const t = (text: string) => ({ type: 'text', text });

describe('inline math', () => {
  it('reads $…$ and \\(…\\) as formulas', () => {
    expect(parseInline('Let $x^2$ and \\(a_i\\) be')).toEqual([
      t('Let '),
      m('x^2'),
      t(' and '),
      m('a_i'),
      t(' be'),
    ]);
  });

  it('reads \\[…\\] inside a line as a formula, like the display form it came from', () => {
    expect(parseInline('The set \\[ [1, 2] \\] is closed')).toEqual([
      t('The set '),
      m('[1, 2]'),
      t(' is closed'),
    ]);
    expect(parseMarkdown('\\[x^2\\] is a square')).toEqual([
      { type: 'paragraph', children: [m('x^2'), t(' is a square')] },
    ]);
    expect(parseInline('so \\[x + 1')).toEqual([t('so \\[x + 1')]);
  });

  it('keeps prices as text', () => {
    expect(parseInline('It costs $5 and $10 today')).toEqual([t('It costs $5 and $10 today')]);
    expect(parseInline('$5 or $x$')).toEqual([t('$5 or '), m('x')]);
    expect(parseInline('a $ b $ c')).toEqual([t('a $ b $ c')]);
    expect(parseInline('$x $5')).toEqual([t('$x $5')]);
  });

  it('treats an escaped dollar as a literal', () => {
    expect(parseInline('pay \\$5 and \\$6')).toEqual([t('pay $5 and $6')]);
    expect(parseInline('$a\\$b$')).toEqual([m('a\\$b')]);
  });

  it('does not look inside code spans and does not parse math content', () => {
    expect(parseInline('`$x$` and $a *b* [1]$')).toEqual([
      { type: 'code', text: '$x$' },
      t(' and '),
      m('a *b* [1]'),
    ]);
    expect(parseInline('`a $ b` then $c$')).toEqual([
      { type: 'code', text: 'a $ b' },
      t(' then '),
      m('c'),
    ]);
  });

  it('keeps citations next to math', () => {
    expect(parseInline('$E=mc^2$ [2]')).toEqual([
      m('E=mc^2'),
      t(' '),
      { type: 'cite', numbers: [2], raw: '[2]' },
    ]);
    expect(parseInline('**$x$**')).toEqual([{ type: 'strong', children: [m('x')] }]);
  });

  it('leaves unterminated delimiters as text', () => {
    expect(parseInline('so $x + 1')).toEqual([t('so $x + 1')]);
    expect(parseInline('so \\(x + 1')).toEqual([t('so \\(x + 1')]);
    expect(parseInline('$$x')).toEqual([t('$$x')]);
  });

  it('reads an inline $$…$$', () => {
    expect(parseInline('see $$a+b$$ here')).toEqual([t('see '), m('a+b'), t(' here')]);
  });
});

describe('long lines', () => {
  it('parses 100 KB of unclosed openers quickly and keeps the text', () => {
    for (const unit of ['x \\( ', 'x \\[ ', 'x **a ', 'x $a ']) {
      const text = unit.repeat(Math.ceil(100_000 / unit.length));
      const start = performance.now();
      const nodes = parseInline(text);
      expect(performance.now() - start).toBeLessThan(100);
      expect(nodes.map((n) => (n.type === 'text' ? n.text : '')).join('')).toBe(text);
    }
  });

  it('keeps spans across the former chunk boundary and across multiple chunks', () => {
    for (const prefix of ['a'.repeat(1022), 'word '.repeat(204)]) {
      const formula = 'x + '.repeat(600) + '1';
      expect(parseInline(prefix + '$' + formula + '$ **bold phrase**')).toEqual([
        t(prefix),
        m(formula),
        t(' '),
        { type: 'strong', children: [t('bold phrase')] },
      ]);
      expect(parseInline(prefix + '**bold phrase**')).toEqual([
        t(prefix),
        { type: 'strong', children: [t('bold phrase')] },
      ]);
    }
    const word = 'ә'.repeat(100_000);
    expect(parseInline(word)).toEqual([t(word)]);
  });

  it('reads long rows of prices and headings with interior hashes in a single pass', () => {
    const prices = '$5 '.repeat(20_000).trimEnd();
    const heading = '#'.repeat(50_000) + ' heading';
    const start = performance.now();
    const blocks = parseMarkdown(
      '# ' + heading + ' ### \nItem | Prices\n---|---\nBook | ' + prices,
    );
    expect(performance.now() - start).toBeLessThan(1500);
    expect(blocks[0]).toEqual({ type: 'heading', children: [t(heading)] });
    expect(blocks[1]).toMatchObject({ rows: [[[t('Book')], [t(prices)]]] });
  });

  it('trims only the last run of heading hashes and keeps empty headings', () => {
    expect(parseMarkdown('# Text # ##  \n# ### \n# a\u2028b')).toEqual([
      { type: 'heading', children: [t('Text #')] },
      { type: 'heading', children: [] },
      { type: 'paragraph', children: [t('# a\u2028b')] },
    ]);
  });

  it('still reads formatting inside a long paragraph', () => {
    const nodes = parseInline(`${'word '.repeat(600)}**bold** and $x$`);
    expect(nodes.some((n) => n.type === 'strong')).toBe(true);
    expect(nodes.some((n) => n.type === 'math')).toBe(true);
  });
});

describe('display math', () => {
  it('reads a one-line $$…$$ paragraph', () => {
    expect(parseMarkdown('$$ \\int_0^1 x\\,dx $$')).toEqual([
      { type: 'math', text: '\\int_0^1 x\\,dx' },
    ]);
  });

  it('reads multi-line $$ and \\[ blocks and keeps the text around', () => {
    expect(parseMarkdown('Before\n$$\na = b\n  + c\n$$\nAfter')).toEqual([
      { type: 'paragraph', children: [t('Before')] },
      { type: 'math', text: 'a = b\n  + c' },
      { type: 'paragraph', children: [t('After')] },
    ]);
    expect(parseMarkdown('\\[\n\\frac{1}{2}\n\\]')).toEqual([
      { type: 'math', text: '\\frac{1}{2}' },
    ]);
    expect(parseMarkdown('\\[x^2\\]')).toEqual([{ type: 'math', text: 'x^2' }]);
  });

  it('never parses markdown inside a formula', () => {
    expect(parseMarkdown('$$\n# a *b* [1]\n- c\n$$')).toEqual([
      { type: 'math', text: '# a *b* [1]\n- c' },
    ]);
  });

  it('keeps $$ inside a code fence verbatim', () => {
    expect(parseMarkdown('```\n$$ x $$\n```')).toEqual([
      { type: 'code', text: '$$ x $$', lang: '' },
    ]);
  });

  it('treats an unterminated or empty block as text', () => {
    expect(parseMarkdown('$$\nx = 1')).toEqual([{ type: 'paragraph', children: [t('$$\nx = 1')] }]);
    expect(parseMarkdown('$$$$')).toEqual([{ type: 'paragraph', children: [t('$$$$')] }]);
  });

  it('treats $$x$$ followed by prose as an inline formula', () => {
    expect(parseMarkdown('$$x$$ is big')).toEqual([
      { type: 'paragraph', children: [m('x'), t(' is big')] },
    ]);
  });
});

describe('tables', () => {
  it('reads header, alignment and inline cells', () => {
    const [table] = parseMarkdown(
      '| Term | Value | Note |\n|:--|:-:|--:|\n| **a** | $x^2$ | `c` |\n| b | 2 [1] | |',
    );
    expect(table).toEqual({
      type: 'table',
      align: ['left', 'center', 'right'],
      header: [[t('Term')], [t('Value')], [t('Note')]],
      rows: [
        [[{ type: 'strong', children: [t('a')] }], [m('x^2')], [{ type: 'code', text: 'c' }]],
        [[t('b')], [t('2 '), { type: 'cite', numbers: [1], raw: '[1]' }], []],
      ],
    });
  });

  it('tolerates missing outer pipes and no alignment markers', () => {
    expect(parseMarkdown('a | b\n--- | ---\n1 | 2')).toEqual([
      {
        type: 'table',
        align: [null, null],
        header: [[t('a')], [t('b')]],
        rows: [[[t('1')], [t('2')]]],
      },
    ]);
  });

  it('keeps pipes inside math, code and escapes within one cell', () => {
    const [table] = parseMarkdown('| f | g |\n|---|---|\n| $|x|$ | `a|b` \\| c |');
    expect(table).toMatchObject({
      rows: [[[m('|x|')], [{ type: 'code', text: 'a|b' }, t(' | c')]]],
    });
  });

  it('pads short rows, drops extra cells and ends at a blank line', () => {
    const blocks = parseMarkdown('| a | b |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |\n\nafter');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      rows: [
        [[t('1')], []],
        [[t('1')], [t('2')]],
      ],
    });
  });

  it('needs a matching alignment row, otherwise it is text', () => {
    expect(parseMarkdown('| a | b |\n|---|')[0]?.type).toBe('paragraph');
    expect(parseMarkdown('| a | b |\n| x | y |')[0]?.type).toBe('paragraph');
    expect(parseMarkdown('a\n---')[0]?.type).toBe('paragraph');
  });

  it('caps columns and rows', () => {
    const cols = 60;
    const row = `|${Array.from({ length: cols }, () => ' x ').join('|')}|`;
    const sep = `|${Array.from({ length: cols }, () => '---').join('|')}|`;
    const body = Array.from({ length: 520 }, () => row).join('\n');
    const [table] = parseMarkdown(`${row}\n${sep}\n${body}`);
    if (table?.type !== 'table') throw new Error('no table');
    expect(table.header).toHaveLength(50);
    expect(table.align).toHaveLength(50);
    expect(table.rows).toHaveLength(500);
    expect(table.rows[0]).toHaveLength(50);
  });

  it('keeps prices in cells as cells', () => {
    const [table] = parseMarkdown('| Item | Price | Old |\n|---|---|---|\n| tea | $5 | $10 |');
    expect(table).toMatchObject({ rows: [[[t('tea')], [t('$5')], [t('$10')]]] });
  });

  it('interrupts a paragraph', () => {
    expect(parseMarkdown('intro\n| a |\n|---|\n| 1 |').map((b) => b.type)).toEqual([
      'paragraph',
      'table',
    ]);
  });
});

describe('stripPreferences', () => {
  it('removes complete preferences and preserves text the backend released', () => {
    expect(stripPreferences('Ok.\n<preference>short sessions</preference>')).toBe('Ok.');
    expect(stripPreferences(`<preference>${'a'.repeat(512)}</preference>`)).toBe('');
    // A second opener means the first one started no block, as the backend reads the stream.
    expect(stripPreferences('Write <preference> to save one.\n<preference>x</preference>')).toBe(
      'Write <preference> to save one.',
    );
    expect(stripPreferences('<preference><preference>a</preference>')).toBe('<preference>');
    expect(stripPreferences('Ok.\n<preference>short ses')).toBe('Ok.\n<preference>short ses');
    expect(stripPreferences('Ok. <prefer')).toBe('Ok. <prefer');
    const long = `<preference>${'😀'.repeat(513)}</preference>`;
    expect(stripPreferences(long)).toBe(long);
    expect(stripPreferences('a < b and c')).toBe('a < b and c');
  });
});
