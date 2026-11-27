/** `## [MM:SS]` (or `[H:MM:SS]`) heading lines of a YouTube transcript note. */
const HEADING = /^## \[((?:\d+:)?\d{1,2}:\d{2})\]$/gm;
const VIDEO_URL = /^source_url: https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})\s*$/m;

export type TranscriptPart = { text: string } | { label: string; seconds: number };

/** Seconds in a `MM:SS` or `H:MM:SS` label. */
export function timestampSeconds(label: string): number {
  return label.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

export function youtubeTimeUrl(videoId: string, seconds: number): string {
  return `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`;
}

/** The video a `youtube` note came from, read from its frontmatter. */
export function videoIdOf(noteText: string): string | null {
  return VIDEO_URL.exec(noteText)?.[1] ?? null;
}

/** Text cut around its timestamp headings; the line break after a heading stays in the text. */
export function splitTimestamps(text: string): TranscriptPart[] {
  const parts: TranscriptPart[] = [];
  let from = 0;
  for (const match of text.matchAll(HEADING)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ label: match[1], seconds: timestampSeconds(match[1]) });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
