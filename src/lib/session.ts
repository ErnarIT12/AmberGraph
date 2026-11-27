/** Pure rules of the learning session: queue, connect question, step machine, rating, summary. */
import type { ConceptMemory } from './api/concepts';
import type { Check, Rating } from './api/session';
import { layoutGraph } from './graphLayout';

export interface SessionConcept {
  id: string;
  title: string;
  requires: string[];
}

export const MAX_DUE = 20;
export const MAX_NEW = 5;
export const MAX_TOTAL = 20;
/** A prerequisite "sticks" at this retrievability. */
export const STICK = 0.8;
export const MAX_ATTEMPTS = 3;

export type Memory = Record<string, ConceptMemory>;

export interface QueueItem {
  id: string;
  kind: 'due' | 'new';
}

export interface Queue {
  items: QueueItem[];
  due: number;
  fresh: number;
}

/** Never-reviewed concepts whose known prerequisites all stick, by graph layer then title. */
export function unlockedNew<C extends SessionConcept>(concepts: C[], memory: Memory): C[] {
  const known = new Set(concepts.map((c) => c.id));
  const layer = new Map(layoutGraph(concepts).nodes.map((n) => [n.id, n.layer ?? 0]));
  const sticks = (id: string) => {
    const m = memory[id];
    return !!m && m.reviews > 0 && (m.retrievability ?? 0) >= STICK;
  };
  return concepts
    .filter((c) => (memory[c.id]?.reviews ?? 0) === 0)
    .filter((c) => c.requires.filter((r) => r !== c.id && known.has(r)).every(sticks))
    .sort(
      (a, b) =>
        (layer.get(a.id) ?? 0) - (layer.get(b.id) ?? 0) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
}

/** The concepts anchored in at least one of the given sources (library document ids). */
export function inSources<C extends SessionConcept & { sources: ReadonlyArray<{ note: string }> }>(
  concepts: C[],
  sources: readonly string[],
): C[] {
  const wanted = new Set(sources);
  return concepts.filter((c) => c.sources.some((anchor) => wanted.has(anchor.note)));
}

/** Due first, most forgotten first (at most 20); then unlocked new ones (at most 5); 20 in all. */
export function buildQueue(concepts: SessionConcept[], memory: Memory, now: number): Queue {
  const due = concepts
    .filter((c) => {
      const m = memory[c.id];
      return !!m && m.reviews > 0 && m.due !== null && m.due <= now;
    })
    .sort(
      (a, b) =>
        (memory[a.id].retrievability ?? 1) - (memory[b.id].retrievability ?? 1) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, MAX_DUE);
  const fresh = unlockedNew(concepts, memory).slice(0, Math.min(MAX_NEW, MAX_TOTAL - due.length));
  return {
    items: [
      ...due.map((c): QueueItem => ({ id: c.id, kind: 'due' })),
      ...fresh.map((c): QueueItem => ({ id: c.id, kind: 'new' })),
    ],
    due: due.length,
    fresh: fresh.length,
  };
}

/** Studied concepts below 90% retrievability, the lowest first, for "Fading soon". */
export function fading(concepts: SessionConcept[], memory: Memory, limit = 5): SessionConcept[] {
  return concepts
    .filter((c) => (memory[c.id]?.reviews ?? 0) > 0 && (memory[c.id].retrievability ?? 1) < 0.9)
    .sort(
      (a, b) =>
        (memory[a.id].retrievability ?? 1) - (memory[b.id].retrievability ?? 1) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, limit);
}

/** Earliest future review time (Unix seconds), or null when nothing is scheduled. */
export function nextDue(memory: Memory, now: number): number | null {
  const times = Object.values(memory)
    .filter((m) => m.reviews > 0 && m.due !== null && m.due > now)
    .map((m) => m.due as number);
  return times.length ? Math.min(...times) : null;
}

/** FNV-1a of both strings: a stable pseudo-random number. */
function seeded(a: string, b: string): number {
  let h = 2166136261;
  for (const ch of `${a}\n${b}`) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
}

export interface ConnectQuestion {
  /** `buildsOn`: which does X build on. `leadsTo`: which builds on X. */
  kind: 'buildsOn' | 'leadsTo';
  /** Concept ids in display order. */
  options: string[];
  answer: string;
}

/**
 * One single-choice question from the graph, or null when it does not apply: the concept has no
 * links, fewer than two other concepts exist, or no distractor is left. Same input, same question.
 */
export function buildConnect(
  concept: SessionConcept,
  all: SessionConcept[],
): ConnectQuestion | null {
  const others = all.filter((c) => c.id !== concept.id);
  if (others.length < 2) return null;
  const requires = new Set(concept.requires);
  const prerequisites = others.filter((c) => requires.has(c.id));
  const dependents = others.filter((c) => c.requires.includes(concept.id));
  const kind = prerequisites.length > 0 ? 'buildsOn' : dependents.length > 0 ? 'leadsTo' : null;
  if (!kind) return null;
  const linked = new Set((kind === 'buildsOn' ? prerequisites : dependents).map((c) => c.id));
  const byHash = (a: SessionConcept, b: SessionConcept) =>
    seeded(concept.id, a.id) - seeded(concept.id, b.id);
  const answer = [...linked].map((id) => others.find((c) => c.id === id)!).sort(byHash)[0];
  const distractors = others
    .filter((c) => !linked.has(c.id))
    .sort(byHash)
    .slice(0, 3);
  if (distractors.length === 0) return null;
  const options = [answer, ...distractors].sort(
    (a, b) => seeded(a.id, concept.id) - seeded(b.id, concept.id),
  );
  return { kind, options: options.map((c) => c.id), answer: answer.id };
}

export type Phase = 'recall' | 'checking' | 'feedback' | 'reveal' | 'connect' | 'retain';

export interface StepState {
  phase: Phase;
  /** Checks started on this concept. */
  attempt: number;
  /** Hints shown so far, oldest first. */
  hints: string[];
  /** The last check; with "I don't know" it is the one after the reveal. */
  check: Check | null;
  /** No model, or the model failed: the user compares with the source. */
  selfCheck: boolean;
  /** The user said "I don't know". */
  idk: boolean;
  /** The model failed for this concept (one-line notice). */
  notice: boolean;
  /** After "I don't know": the say-it-yourself attempt is over. */
  said: boolean;
}

export type StepEvent =
  | { type: 'submit' }
  | { type: 'checked'; check: Check }
  | { type: 'failed' }
  | { type: 'idk' }
  | { type: 'compare' }
  | { type: 'retry' }
  | { type: 'source' }
  | { type: 'continue'; connect: boolean }
  | { type: 'skip'; connect: boolean };

export const initialStep = (selfCheck: boolean): StepState => ({
  phase: 'recall',
  attempt: 0,
  hints: [],
  check: null,
  selfCheck,
  idk: false,
  notice: false,
  said: false,
});

/** The say-it attempt after "I don't know" is open. */
export const canSay = (s: StepState): boolean =>
  s.phase === 'reveal' && s.idk && !s.said && !s.selfCheck;

/** Another try is allowed after a feedback that was not correct. */
export const canRetry = (s: StepState): boolean =>
  s.phase === 'feedback' && s.attempt < MAX_ATTEMPTS;

/** Moves one concept through its steps. Events that do not fit the phase change nothing. */
export function step(s: StepState, e: StepEvent): StepState {
  switch (e.type) {
    case 'submit':
      return s.phase === 'recall' || canSay(s)
        ? { ...s, phase: 'checking', attempt: s.idk ? s.attempt : s.attempt + 1 }
        : s;
    case 'checked': {
      if (s.phase !== 'checking') return s;
      if (s.idk) return { ...s, phase: 'reveal', said: true, check: e.check };
      const hints =
        e.check.hint && e.check.verdict !== 'correct' ? [...s.hints, e.check.hint] : s.hints;
      return {
        ...s,
        check: e.check,
        hints,
        phase: e.check.verdict === 'correct' ? 'reveal' : 'feedback',
      };
    }
    case 'failed':
      if (s.phase !== 'checking') return s;
      return s.idk
        ? { ...s, phase: 'reveal', said: true, notice: true }
        : { ...s, phase: 'recall', attempt: s.attempt - 1, selfCheck: true, notice: true };
    case 'idk':
      return s.phase === 'recall' ? { ...s, phase: 'reveal', idk: true } : s;
    case 'compare':
      return s.phase === 'recall' && s.selfCheck ? { ...s, phase: 'reveal' } : s;
    case 'retry':
      return canRetry(s) ? { ...s, phase: 'recall' } : s;
    case 'source':
      return s.phase === 'feedback' ? { ...s, phase: 'reveal' } : s;
    case 'skip':
      return canSay(s) ? { ...s, phase: e.connect ? 'connect' : 'retain' } : s;
    case 'continue':
      if (s.phase === 'reveal' && !canSay(s))
        return { ...s, phase: e.connect ? 'connect' : 'retain' };
      return s.phase === 'connect' ? { ...s, phase: 'retain' } : s;
  }
}

/** The four visible steps; reveal belongs to Explain. */
export const STEPS = ['recall', 'explain', 'connect', 'retain'] as const;
export type StepName = (typeof STEPS)[number];

export function stepOf(phase: Phase): StepName {
  if (phase === 'recall') return 'recall';
  if (phase === 'connect' || phase === 'retain') return phase;
  return 'explain';
}

/** What Amber suggests the user rates themselves; null when it cannot tell (self-check). */
export function suggestRating(s: StepState): Rating | null {
  if (s.idk) return 'again';
  if (s.selfCheck || !s.check) return null;
  if (s.check.verdict === 'incorrect') return 'again';
  if (s.check.verdict === 'partial') return 'hard';
  return s.attempt === 1 ? 'good' : 'hard';
}

export type RatingReason = 'first' | 'hint' | 'source' | 'self';

/** Why Retain suggests what it does, in the user's terms. */
export function ratingReason(s: StepState): RatingReason {
  const rating = suggestRating(s);
  if (rating === null) return 'self';
  if (rating === 'good') return 'first';
  return rating === 'hard' && s.check?.verdict === 'correct' && !s.idk ? 'hint' : 'source';
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['minute', 60],
  ['hour', 3600],
  ['day', 86400],
  ['month', 30 * 86400],
  ['year', 365 * 86400],
];

/** "in 10 min", "in 3 days": when a rating brings the concept back (Unix seconds). */
export function formatInterval(due: number, now: number, locale: string): string {
  const seconds = Math.max(due - now, 0);
  // A little under a unit still reads as that unit: 23h59m is "in 1 day".
  const [unit, size] = [...UNITS].reverse().find(([, size]) => seconds / size >= 0.95) ?? UNITS[0];
  const value = Math.max(Math.round(seconds / size), 1);
  const text = new Intl.RelativeTimeFormat(locale, { style: 'short', numeric: 'always' }).format(
    value,
    unit,
  );
  return text.replace(/\.$/, '');
}

export interface Result {
  id: string;
  kind: 'due' | 'new';
  rating: Rating;
}

export interface Summary {
  reviewed: number;
  learned: number;
  /** Concepts coming back by the end of tomorrow. */
  tomorrow: number;
  /** Up to three concepts rated Again or Hard, Again first. */
  weakest: Result[];
  /** Ids of concepts that became available during the session. */
  unlocked: string[];
  queue: Queue;
  next: number | null;
}

export function buildSummary(input: {
  results: Result[];
  concepts: SessionConcept[];
  memory: Memory;
  /** Ids unlocked before the session. */
  before: string[];
  /** Unix seconds. */
  now: number;
}): Summary {
  const { results, concepts, memory, before, now } = input;
  const d = new Date(now * 1000);
  const endOfTomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2).getTime() / 1000;
  const had = new Set(before);
  const order: Rating[] = ['again', 'hard'];
  return {
    reviewed: results.length,
    learned: results.filter((r) => r.kind === 'new').length,
    tomorrow: Object.values(memory).filter(
      (m) => m.reviews > 0 && m.due !== null && m.due > now && m.due < endOfTomorrow,
    ).length,
    weakest: results
      .filter((r) => order.includes(r.rating))
      .sort(
        (a, b) =>
          order.indexOf(a.rating) - order.indexOf(b.rating) ||
          (memory[a.id]?.due ?? Infinity) - (memory[b.id]?.due ?? Infinity),
      )
      .slice(0, 3),
    unlocked: unlockedNew(concepts, memory)
      .map((c) => c.id)
      .filter((id) => !had.has(id)),
    queue: buildQueue(concepts, memory, now),
    next: nextDue(memory, now),
  };
}
