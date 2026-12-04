import type { TFunction } from 'i18next';

/** Offsets are UTF-16 code units, the unit of JS string indexes and of `start_utf16`/`end_utf16`. */
export interface TextRange {
  start: number;
  end: number;
}

/** A highlighted passage, in the offsets of the full note text (frontmatter included). */
export interface NoteMark extends TextRange {
  id: string;
}

export interface NoteView {
  /** The note without its YAML frontmatter. */
  body: string;
  /** UTF-16 length of the frontmatter that was cut off the front. */
  offset: number;
  /** The cited range inside `body`, or null when absent or empty. */
  range: TextRange | null;
  /** The marker lines of an imported book inside `body`; empty for any other note. */
  pages: PageLine[];
}

/** One page marker line, its line ending included. */
export interface PageLine extends TextRange {
  /** The page that starts here; null when the line was edited and no longer says. */
  page: number | null;
}

/** A run of body text: plain, part of one mark, or the search citation (which wins). */
export interface TextSegment {
  text: string;
  markId: string | null;
  citation: boolean;
}

/** What is shown, in order: runs of text, and the places where a page of a book starts. */
export type Segment = TextSegment | { page: number };

/**
 * UTF-16 length of a leading `---` ... `---` frontmatter block, including its closing line;
 * 0 when there is none. Matches the backend: delimiter lines may carry trailing whitespace.
 */
export function frontmatterLength(text: string): number {
  const lines = text.split(/(?<=\n)/);
  if (lines[0]?.trimEnd() !== '---') return 0;
  let length = lines[0].length;
  for (const line of lines.slice(1)) {
    length += line.length;
    if (line.trimEnd() === '---') return length;
  }
  return 0;
}

const BOOK_KIND = /^kind: +(["']?)(pdf|epub)\1\s*$/m;
/** A UUID, hyphenated or not, as the backend reads one. */
const UUID_ID = /^id: +(["']?)([0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})\1\s*$/im;

/** Amber writes page markers only into a PDF or EPUB it imported, under all of its fields. */
function isImportedBook(header: string): boolean {
  return (
    BOOK_KIND.test(header) &&
    UUID_ID.test(header) &&
    /^title: +\S/m.test(header) &&
    /^source_sha256: +\S/m.test(header) &&
    /^imported_at: +\d+\s*$/m.test(header)
  );
}

const MAX_PAGE = 999_999;

/**
 * The `<!-- page N -->` lines of a book's body, read as the backend reads them. Numbers that run
 * backwards were changed by hand, so then no line names a page.
 */
function pageLines(body: string): PageLine[] {
  const lines: PageLine[] = [];
  let start = 0;
  let last = 0;
  let backwards = false;
  for (const line of body.split(/(?<=\n)/)) {
    const end = start + line.length;
    const label = /^<!-- page (\S+) -->$/.exec(line.trim())?.[1];
    if (label !== undefined) {
      const number = /^\d+$/.test(label) ? Number(label) : 0;
      const page = number >= 1 && number <= MAX_PAGE ? number : null;
      if (page !== null) {
        backwards ||= page < last;
        last = page;
      }
      lines.push({ start, end, page });
    }
    start = end;
  }
  return backwards ? lines.map((line) => ({ ...line, page: null })) : lines;
}

/** Hides the frontmatter and shifts a citation range (in full-note offsets) to match the body. */
export function prepareNote(text: string, citation: TextRange | null): NoteView {
  const offset = frontmatterLength(text);
  const body = text.slice(offset);
  const pages = isImportedBook(text.slice(0, offset)) ? pageLines(body) : [];
  if (!citation) return { body, offset, range: null, pages };
  const start = Math.min(Math.max(citation.start - offset, 0), body.length);
  const end = Math.min(Math.max(citation.end - offset, 0), body.length);
  return { body, offset, range: end > start ? { start, end } : null, pages };
}

/** Shifts marks into body offsets, drops empty ones, sorts them and clips overlaps (earlier wins). */
function clipMarks(marks: NoteMark[], offset: number, length: number): NoteMark[] {
  const clamp = (value: number) => Math.min(Math.max(value - offset, 0), length);
  const sorted = marks
    .map((mark) => ({ id: mark.id, start: clamp(mark.start), end: clamp(mark.end) }))
    .filter((mark) => mark.end > mark.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const clipped: NoteMark[] = [];
  let cursor = 0;
  for (const mark of sorted) {
    const start = Math.max(mark.start, cursor);
    if (mark.end <= start) continue;
    clipped.push({ id: mark.id, start, end: mark.end });
    cursor = mark.end;
  }
  return clipped;
}

/**
 * Cuts the body into consecutive segments: plain text, marked passages and the citation.
 * Marks may overlap each other (the earlier one keeps the shared text); the citation takes
 * precedence over any mark. A mark that spans the citation yields two segments with one id.
 */
export function segmentNote(view: NoteView, marks: NoteMark[] = []): Segment[] {
  const { body, range: citation } = view;
  type Piece = { start: number; end: number; markId: string | null; citation: boolean };
  const pieces: Piece[] = [];
  for (const mark of clipMarks(marks, view.offset, body.length)) {
    if (!citation) {
      pieces.push({ start: mark.start, end: mark.end, markId: mark.id, citation: false });
      continue;
    }
    if (mark.start < citation.start) {
      const end = Math.min(mark.end, citation.start);
      pieces.push({ start: mark.start, end, markId: mark.id, citation: false });
    }
    if (mark.end > citation.end) {
      const start = Math.max(mark.start, citation.end);
      pieces.push({ start, end: mark.end, markId: mark.id, citation: false });
    }
  }
  if (citation) pieces.push({ ...citation, markId: null, citation: true });
  pieces.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  // A marker line is never shown as text: a run that reaches over one is cut around it.
  const push = ({ start, end, markId, citation }: Piece) => {
    let from = start;
    const text = (to: number) => {
      if (to > from) segments.push({ text: body.slice(from, to), markId, citation });
    };
    for (const line of view.pages) {
      if (line.end <= start || line.start >= end) continue;
      text(line.start);
      if (line.start >= start && line.page !== null) segments.push({ page: line.page });
      from = line.end;
    }
    text(end);
  };
  const plain = (start: number, end: number) => push({ start, end, markId: null, citation: false });
  let cursor = 0;
  for (const piece of pieces) {
    plain(cursor, piece.start);
    push(piece);
    cursor = piece.end;
  }
  plain(cursor, body.length);
  return segments;
}

/** The pages of a book a cited passage starts and ends on, where its note marks them. */
export interface Pages {
  page?: number;
  page_end?: number;
}

/** "p. 45" or "pp. 45–46" in the interface language; null for a passage without pages. */
export function pagesLabel(t: TFunction, { page, page_end }: Pages): string | null {
  const first = page ?? page_end;
  if (first === undefined) return null;
  return page_end !== undefined && page_end > first
    ? t('pages.range', { from: first, to: page_end })
    : t('pages.single', { page: first });
}

/** A source's title, followed by the pages of the cited passage. */
export function titleWithPages(t: TFunction, title: string, pages: Pages): string {
  const label = pagesLabel(t, pages);
  return label ? `${title}, ${label}` : title;
}
