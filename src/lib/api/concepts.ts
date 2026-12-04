import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import { AI_ERRORS } from './ai';
import { isLibraryError } from './errors';

/** An anchor's offsets are UTF-16 code units in the full text from `readNote`. */
export interface Anchor {
  note: string;
  path: string;
  quote: string;
  start: number;
  end: number;
}

export interface Concept {
  id: string;
  title: string;
  task?: string;
  aliases: string[];
  definition: string;
  requires: string[];
  sources: Anchor[];
  path: string;
}

export interface Candidate {
  /** Stable within a draft; keeps the user's choices when the list is refreshed. */
  key: string;
  title: string;
  definition: string;
  quote: string;
  start: number;
  end: number;
  requires: string[];
  part: number;
  /** Id of a concept in the vault with the same title. */
  existing: string | null;
  /** That concept already has an anchor here. */
  duplicate: boolean;
}

export interface Draft {
  document_id: string;
  candidates: Candidate[];
  skipped: number;
  parts: number;
  failed_parts: number[];
  finished: boolean;
  provider: string;
  model: string;
  created_at: number;
}

export interface ExtractionPlan {
  words: number;
  parts: number;
  provider: { id: string; name: string; local: boolean } | null;
  model: string | null;
}

export type ExtractEvent =
  | { type: 'started'; parts: number }
  | { type: 'part'; index: number }
  | { type: 'candidates'; items: Candidate[] }
  | { type: 'part_failed'; index: number; error: string }
  | { type: 'done'; found: number; skipped: number; failed_parts: number[] };

export interface AcceptedConcept {
  title: string;
  definition: string;
  quote: string;
  start: number;
  end: number;
  requires: string[];
  existing: string | null;
}

export interface ConceptMark {
  concept_id: string;
  title: string;
  start: number;
  end: number;
}

/** Review state of one concept. `retrievability` is null until it has been studied; `due` is UTC Unix seconds. */
export interface ConceptMemory {
  id: string;
  retrievability: number | null;
  due: number | null;
  reviews: number;
}

const CONCEPT_ERRORS = ['unreadable_answer', 'refused', 'busy'] as const;

/**
 * The i18n key of the message for a rejected concept command: its own codes first, then the
 * library codes (`io` means a file here), then the AI codes; anything else is generic.
 */
export function conceptErrorKey(error: unknown): string {
  if (typeof error !== 'string') return 'concepts.error.unknown';
  if ((CONCEPT_ERRORS as readonly string[]).includes(error)) return `concepts.error.${error}`;
  if (isLibraryError(error)) return `library.error.${error}`;
  if ((AI_ERRORS as readonly string[]).includes(error)) return `settings.ai.error.${error}`;
  return 'concepts.error.unknown';
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const listConcepts = () => call<Concept[]>('list_concepts');
export const conceptMemory = (conceptIds: string[]) =>
  call<ConceptMemory[]>('concept_memory', { conceptIds });
export const conceptMarks = (documentId: string) =>
  call<ConceptMark[]>('concept_marks', { documentId });
export const planExtraction = (documentId: string) =>
  call<ExtractionPlan>('plan_extraction', { documentId });
export const cancelExtraction = (requestId: string) =>
  call<null>('cancel_extraction', { requestId });
export const loadConceptDraft = (documentId: string) =>
  call<Draft | null>('load_concept_draft', { documentId });
export const discardConceptDraft = (documentId: string) =>
  call<null>('discard_concept_draft', { documentId });
export const saveConcepts = (documentId: string, concepts: AcceptedConcept[]) =>
  call<Concept[]>('save_concepts', { documentId, concepts });

/**
 * Runs the extraction. Events arrive through `onEvent` while it works; the promise resolves with
 * the final draft (also after `cancelExtraction`, then with `finished: false`) and rejects with
 * an error code if the run had to stop.
 */
export async function extractConcepts(
  documentId: string,
  requestId: string,
  onEvent: (event: ExtractEvent) => void,
): Promise<Draft | null> {
  if (!isTauri()) return null;
  const channel = new Channel<ExtractEvent>();
  channel.onmessage = onEvent;
  return invoke<Draft>('extract_concepts', { documentId, requestId, onEvent: channel });
}
