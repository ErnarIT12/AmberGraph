import type { TFunction } from 'i18next';
import type { Source } from '@/lib/api/notebooks';
import { titleWithPages } from '@/lib/noteText';
import { stripPreferences } from './parseMarkdown';

/** The backend's limit for the notes of one notebook. */
export const MAX_NOTES = 100_000;
/** The longest topic Studio gets from a question. */
export const MAX_TOPIC = 300;

/** A question as a one-line topic. */
export function topicOf(question: string): string {
  return question.replace(/\s+/g, ' ').trim().slice(0, MAX_TOPIC);
}

/** One answer as a section of the notes: dated heading, the answer, then its sources and pages. */
export function noteEntry(
  date: string,
  question: string,
  answer: string,
  sources: Source[],
  t: TFunction,
): string {
  const first = question.trim().split('\n')[0]?.trim() ?? '';
  const body = stripPreferences(answer).trim();
  const cited = sources.map((s) => `[${s.n}] ${titleWithPages(t, s.title, s)}`).join('; ');
  const tail = cited ? `\n\n${t('notebooks.notes.sources')}: ${cited}` : '';
  return `\n\n## ${date} — ${first}\n\n${body}${tail}`;
}

/** The notes with the entry appended, or null when they would pass the limit. */
export function appendNote(notes: string, entry: string): string | null {
  const next = notes + entry;
  return next.length > MAX_NOTES ? null : next;
}
