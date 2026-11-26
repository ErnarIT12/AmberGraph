/** A tiny Markdown subset for tutor answers: parsed to data, never to HTML. */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  /** `[2]` or `[2, 3]`: numbers of the passages the sentence rests on. */
  | { type: 'cite'; numbers: number[] };

export type Block =
  | { type: 'paragraph' | 'heading' | 'quote'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'code'; text: string };

const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)([^\n]+?)(?<=\S)\*\*|(?<![*\w])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![*\w])|\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/gu;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, strong, em, cite] = match;
    if (match.index > last) out.push({ type: 'text', text: text.slice(last, match.index) });
    if (code !== undefined) out.push({ type: 'code', text: code });
    else if (strong !== undefined) out.push({ type: 'strong', children: parseInline(strong) });
    else if (em !== undefined) out.push({ type: 'em', children: parseInline(em) });
    else out.push({ type: 'cite', numbers: cite.split(',').map((n) => Number(n.trim())) });
    last = match.index + whole.length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

const FENCE = /^\s{0,3}(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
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
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    const quote = QUOTE.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', children: parseInline(heading[1] ?? '') });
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
      blocks.push({ type: 'list', ordered, items: items.map(parseInline) });
    } else if (quote) {
      flush();
      blocks.push({ type: 'quote', children: parseInline(quote[1] ?? '') });
    } else if (line.trim() === '') flush();
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

const PREFERENCE_TAG = '<preference>';

/**
 * Hides the tutor's memory notes (`<preference>…</preference>`) from view, including one that
 * is still being streamed.
 */
export function stripPreferences(text: string): string {
  const whole = text
    .replace(/<preference>[\s\S]*?<\/preference>/g, '')
    .replace(/<preference>[\s\S]*$/, '');
  for (let n = PREFERENCE_TAG.length - 1; n >= 2; n -= 1) {
    if (whole.endsWith(PREFERENCE_TAG.slice(0, n))) return whole.slice(0, -n).trimEnd();
  }
  return whole.trimEnd();
}
