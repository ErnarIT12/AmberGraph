/** Offsets are UTF-16 code units, the unit of JS string indexes and of `start_utf16`/`end_utf16`. */
export interface TextRange {
  start: number;
  end: number;
}

export interface NoteView {
  /** The note without its YAML frontmatter. */
  body: string;
  /** The cited range inside `body`, or null when absent or empty. */
  range: TextRange | null;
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
  if (!citation) return { body, range: null };
  const start = Math.min(Math.max(citation.start - offset, 0), body.length);
  const end = Math.min(Math.max(citation.end - offset, 0), body.length);
  return { body, range: end > start ? { start, end } : null };
}
