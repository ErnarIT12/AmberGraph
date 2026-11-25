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
}

/** A run of body text: plain, part of one mark, or the search citation (which wins). */
export interface Segment {
  text: string;
  markId: string | null;
  citation: boolean;
}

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

/** Hides the frontmatter and shifts a citation range (in full-note offsets) to match the body. */
export function prepareNote(text: string, citation: TextRange | null): NoteView {
  const offset = frontmatterLength(text);
  const body = text.slice(offset);
  if (!citation) return { body, offset, range: null };
  const start = Math.min(Math.max(citation.start - offset, 0), body.length);
  const end = Math.min(Math.max(citation.end - offset, 0), body.length);
  return { body, offset, range: end > start ? { start, end } : null };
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
  let cursor = 0;
  for (const piece of pieces) {
    if (piece.start > cursor) {
      segments.push({ text: body.slice(cursor, piece.start), markId: null, citation: false });
    }
    segments.push({
      text: body.slice(piece.start, piece.end),
      markId: piece.markId,
      citation: piece.citation,
    });
    cursor = piece.end;
  }
  if (cursor < body.length) {
    segments.push({ text: body.slice(cursor), markId: null, citation: false });
  }
  return segments;
}
