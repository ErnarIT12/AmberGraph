/** A tiny Markdown subset for tutor answers: parsed to data, never to HTML. */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  /** TeX source of a formula inside a line; never parsed further. */
  | { type: 'math'; text: string }
  /** `[2]` or `[2, 3]`: numbers of the passages the sentence rests on, and the group as written. */
  | { type: 'cite'; numbers: number[]; raw: string };

export type Align = 'left' | 'center' | 'right' | null;

export type Block =
  | { type: 'paragraph' | 'heading' | 'quote'; children: Inline[] }
  /** `start` is the number an ordered list begins at, when it is not 1. */
  | { type: 'list'; ordered: boolean; start?: number; items: Inline[][] }
  | { type: 'code'; text: string; lang: string }
  /** A display formula: TeX source only. */
  | { type: 'math'; text: string }
  | { type: 'table'; align: Align[]; header: Inline[][]; rows: Inline[][][] };

export const MAX_TABLE_COLS = 50;
export const MAX_TABLE_ROWS = 500;
const MAX_MATH_LINES = 200;

function pushText(out: Inline[], text: string) {
  const prev = out[out.length - 1];
  if (prev?.type === 'text') prev.text += text;
  else if (text) out.push({ type: 'text', text });
}

/** Closers that may have other openers before them. Cache the next match so that a line
 * full of unmatched openers only searches the remaining text once per delimiter. */
function nextCloser(pattern: RegExp) {
  let next = -1;
  return (text: string, from: number) => {
    if (next < from) {
      pattern.lastIndex = from;
      next = pattern.exec(text)?.index ?? Infinity;
    }
    return next;
  };
}

/** Read whole spans even on long lines. The backend follows the same rules in citations.rs. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  // Code, single-dollar math, emphasis and citations stop at the next competing delimiter.
  // The other alternatives match just the opener; their closers are looked up below.
  const inline =
    /\\\$|`([^`\n]+)`|\$\$|\\\(|\\\[|(?<!\d)\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<![\s\\])\$(?!\d)|\*\*(?=\S)|(?<![*\w])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![*\w])|\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/gu;
  const closer = {
    '\\(': nextCloser(/\\\)/gu),
    '\\[': nextCloser(/\\\]/gu),
    $$: nextCloser(/\$\$/gu),
    '**': nextCloser(/(?<=\S)\*\*/gu),
  };
  const lineEnd = nextCloser(/\n/gu);
  const texLineEnd = nextCloser(/[\n\r\u2028\u2029]/gu);
  let last = 0;
  for (let match = inline.exec(text); match; match = inline.exec(text)) {
    const [marker, code, dollar, em, cite] = match;
    const at = match.index;
    let node: Inline;
    if (marker === '\\(' || marker === '\\[' || marker === '$$' || marker === '**') {
      const from = inline.lastIndex;
      const close = closer[marker](text, from + 1);
      const endOfLine = marker.startsWith('\\') ? texLineEnd : lineEnd;
      if (close >= endOfLine(text, from)) {
        inline.lastIndex = at + 1;
        continue;
      }
      const inside = text.slice(from, close);
      node =
        marker === '**'
          ? { type: 'strong', children: parseInline(inside) }
          : { type: 'math', text: inside.trim() };
      inline.lastIndex = close + 2;
    } else if (code !== undefined) node = { type: 'code', text: code };
    else if (dollar !== undefined) node = { type: 'math', text: dollar.trim() };
    else if (em !== undefined) node = { type: 'em', children: parseInline(em) };
    else if (cite !== undefined)
      node = { type: 'cite', numbers: cite.split(',').map(Number), raw: marker };
    else node = { type: 'text', text: '$' };
    pushText(out, text.slice(last, at));
    if (node.type === 'text') pushText(out, node.text);
    else out.push(node);
    last = inline.lastIndex;
  }
  pushText(out, text.slice(last));
  return out;
}

/** Splits a table row on `|`, ignoring `\|`, code spans and `$…$` formulas, and the outer pipes. */
export function splitRow(line: string): string[] {
  const text = line.trim();
  const dollarCloser = nextCloser(/(?<![\s\\])\$(?!\d)/gu);
  const codeCloser = nextCloser(/`/gu);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    const next = text[i + 1] ?? '';
    if (ch === '\\' && next === '|') {
      cell += '|';
      i += 1;
    } else if (ch === '\\' && next) {
      cell += ch + next;
      i += 1;
    } else if (
      (ch === '`' && next !== '`' && next !== '') ||
      (ch === '$' && !/[\s$]/.test(next || ' ') && !/\d/.test(text[i - 1] ?? ''))
    ) {
      const close = ch === '`' ? codeCloser(text, i + 1) : dollarCloser(text, i + 2);
      const end = close < text.length ? close : i;
      cell += text.slice(i, end + 1);
      i = end;
    } else if (ch === '|') {
      cells.push(cell);
      cell = '';
    } else cell += ch;
  }
  cells.push(cell);
  if (text.startsWith('|')) cells.shift();
  if (text.endsWith('|') && !text.endsWith('\\|')) cells.pop();
  return cells.map((c) => c.trim());
}

const ALIGN_CELL = /^(:)?-+(:)?$/;

export function alignOf(line: string): Align[] | null {
  if (!/^[\s|:-]+$/.test(line) || !line.includes('-')) return null;
  const aligns: Align[] = [];
  for (const cell of splitRow(line)) {
    const m = ALIGN_CELL.exec(cell);
    if (!m) return null;
    aligns.push(m[1] && m[2] ? 'center' : m[2] ? 'right' : m[1] ? 'left' : null);
  }
  return aligns.length ? aligns : null;
}

/** A table whose header is `lines[i]` and whose alignment row follows; null when it is not one. */
function readTable(lines: string[], i: number): { block: Block; end: number } | null {
  const head = lines[i] ?? '';
  const align = alignOf(lines[i + 1] ?? '');
  if (!align || !head.trim() || !(head.includes('|') || (lines[i + 1] ?? '').includes('|')))
    return null;
  const header = splitRow(head);
  if (header.length !== align.length) return null;
  const cols = Math.min(header.length, MAX_TABLE_COLS);
  const rows: Inline[][][] = [];
  let end = i + 1;
  for (let j = i + 2; j < lines.length; j += 1) {
    const line = lines[j] ?? '';
    if (!line.trim() || !line.includes('|')) break;
    end = j;
    if (rows.length >= MAX_TABLE_ROWS) continue;
    const cells = splitRow(line);
    rows.push(Array.from({ length: cols }, (_, c) => parseInline(cells[c] ?? '')));
  }
  return {
    end,
    block: {
      type: 'table',
      align: align.slice(0, cols),
      header: header.slice(0, cols).map(parseInline),
      rows,
    },
  };
}

const MATH_DELIMS = [
  { open: '$$', close: '$$' },
  { open: '\\[', close: '\\]' },
] as const;

/**
 * A display formula that starts a line: `$$…$$` or `\[…\]`, on one line or several. Null when it
 * never closes, is empty, or is followed by prose on its closing line (then it is inline).
 */
function readMathBlock(
  lines: string[],
  i: number,
): { text: string; end: number; rest: string } | null {
  const first = (lines[i] ?? '').trimStart();
  const delim = MATH_DELIMS.find((d) => first.startsWith(d.open));
  if (!delim) return null;
  const parts: string[] = [];
  let current = first.slice(delim.open.length);
  for (let j = i; j < lines.length && j - i < MAX_MATH_LINES; j += 1) {
    const at = current.indexOf(delim.close);
    if (at !== -1) {
      parts.push(current.slice(0, at));
      const text = parts.join('\n').trim();
      const rest = current.slice(at + delim.close.length).trim();
      if (!text || (j === i && rest)) return null;
      return { text, end: j, rest };
    }
    parts.push(current);
    current = lines[j + 1] ?? '';
  }
  return null;
}

export const FENCE = /^\s{0,3}(```|~~~)\s*([^\s`]*)/;
const HEADING_PREFIX = /^\s{0,3}#{1,6}\s+/;

function headingText(line: string): string | null {
  const prefix = HEADING_PREFIX.exec(line);
  if (!prefix) return null;
  const body = line.slice(prefix[0].length).trimEnd();
  let end = body.length;
  while (end > 0 && body[end - 1] === '#') end -= 1;
  const text = body.slice(0, end).trimEnd();
  // A heading's text occupies one line, including for Unicode line separators.
  return /[\u2028\u2029]/u.test(text) ? null : text;
}

const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

/** Splits text into blocks. An unfinished code fence (a reply still streaming) stays open. */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length)
      blocks.push({ type: 'paragraph', children: parseInline(paragraph.join('\n')) });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const code: string[] = [];
      for (
        i += 1;
        i < lines.length && !(lines[i] ?? '').trimStart().startsWith(fence[1] ?? '');
        i += 1
      ) {
        code.push(lines[i] ?? '');
      }
      blocks.push({ type: 'code', text: code.join('\n'), lang: fence[2] ?? '' });
      continue;
    }
    const math = readMathBlock(lines, i);
    if (math) {
      flush();
      blocks.push({ type: 'math', text: math.text });
      i = math.end;
      if (math.rest) paragraph.push(math.rest);
      continue;
    }
    const table = readTable(lines, i);
    if (table) {
      flush();
      blocks.push(table.block);
      i = table.end;
      continue;
    }
    const heading = headingText(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    const quote = QUOTE.exec(line);
    if (heading !== null) {
      flush();
      blocks.push({ type: 'heading', children: parseInline(heading) });
    } else if (bullet || numbered) {
      flush();
      const ordered = !bullet;
      const items: string[] = [];
      for (; i < lines.length; i += 1) {
        const current = lines[i] ?? '';
        const item = (ordered ? NUMBERED : BULLET).exec(current);
        if (item) items.push(item[1] ?? '');
        else if (!current.trim() && (ordered ? NUMBERED : BULLET).test(lines[i + 1] ?? ''))
          continue;
        else if (current.trim() && /^\s+\S/.test(current) && items.length) {
          items[items.length - 1] += `\n${current.trim()}`;
        } else break;
      }
      i -= 1;
      // "3. Newton's third law" on its own must not turn into "1.".
      const start = ordered ? parseInt(line.trim(), 10) : 1;
      blocks.push({
        type: 'list',
        ordered,
        ...(start !== 1 && { start }),
        items: items.map(parseInline),
      });
    } else if (quote) {
      flush();
      blocks.push({ type: 'quote', children: parseInline(quote[1] ?? '') });
    } else if (line.trim() === '') flush();
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

/**
 * Hides complete `<preference>…</preference>` notes. The backend holds a possible note back while
 * it streams and releases it as text when it turns out to be none: a block over 512 characters,
 * one that a second opener interrupts, or one the answer ends inside. Those stay visible.
 */
export function stripPreferences(text: string): string {
  return text
    .replace(/<preference>(?:(?!<preference>)[\s\S]){0,512}?<\/preference>/gu, '')
    .trimEnd();
}
