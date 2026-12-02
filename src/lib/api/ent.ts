import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import type { Source } from './notebooks';

export type EntSubject =
  | 'history_of_kazakhstan'
  | 'reading_literacy'
  | 'mathematical_literacy'
  | 'mathematics'
  | 'physics'
  | 'informatics'
  | 'geography'
  | 'biology'
  | 'chemistry'
  | 'foreign_language_english'
  | 'foreign_language_german'
  | 'foreign_language_french'
  | 'world_history'
  | 'fundamentals_of_law'
  | 'kazakh_language'
  | 'russian_language'
  | 'kazakh_literature'
  | 'russian_literature';

export interface EntBlueprint {
  single: number;
  context_blocks: number[];
  matching: number;
  multiple: number;
  threshold: number;
}

export type EntDifficulty = 'A' | 'B' | 'C';

type FourOptions = [string, string, string, string];

export interface EntContextQuestion {
  id: string;
  difficulty: EntDifficulty;
  explanation: string;
  stem: string;
  options: FourOptions;
  correct: number;
}

export type EntContent =
  | { kind: 'single'; stem: string; options: FourOptions; correct: number }
  | { kind: 'context'; stimulus: string; questions: EntContextQuestion[] }
  | {
      kind: 'matching';
      stem: string;
      left: [string, string];
      right: FourOptions;
      correct: [number, number];
    }
  | {
      kind: 'multiple';
      stem: string;
      options: [...FourOptions, string, string];
      correct: [number] | [number, number] | [number, number, number];
    };

export interface EntItem {
  schema: 1;
  id: string;
  topic: string;
  difficulty: EntDifficulty;
  lang: 'ru' | 'kk';
  explanation: string;
  cites: (Source & { source_sha256: string })[];
  content: EntContent;
  /** Passed blind verification; the UI warns about items that did not. */
  verified: boolean;
}

export type EntAnswer =
  | { kind: 'single'; selected: number | null }
  | { kind: 'matching'; selected: [number | null, number | null] }
  | { kind: 'multiple'; selected: number[] };

export interface EntTaskResult {
  task_id: string;
  answer: EntAnswer;
  points: 0 | 1 | 2;
  elapsed_ms: number;
}

export interface EntAttempt {
  schema: 1;
  subject: EntSubject;
  mode: 'subject_drill' | 'topic_practice';
  /** Unix milliseconds, UTC. */
  started: number;
  finished: number;
  items: { item: EntItem; results: EntTaskResult[] }[];
}

export type EntItemType = EntContent['kind'];
export type EntLang = EntItem['lang'];
/** `second` is the list for schools whose language of instruction is not the subject's. */
export type EntMedium = 'native' | 'second';

export type EntRequest =
  | { mode: 'full' }
  /** `count` items (1 to 60), taking the chosen types in turn. */
  | { mode: 'practice'; types: EntItemType[]; count: number };

export interface EntEstimate {
  items: number;
  tasks: number;
  min_calls: number;
  max_calls: number;
  provider: string;
  provider_name: string;
  model: string;
  leaves_device: boolean;
}

export type EntDropReason =
  | 'invalid'
  | 'citation'
  | 'gives_away'
  | 'maths'
  | 'language'
  | 'disagreed'
  | 'unreadable'
  | 'not_written'
  | 'duplicate';

export interface EntDropped {
  topic: string;
  kind: EntItemType;
  reason: EntDropReason;
}

export interface EntTopicRef {
  id: string;
  title: string;
}

export interface EntProgress {
  batch: number;
  batches: number;
  /** Items saved so far. */
  accepted: number;
  /** Items dropped in this batch. */
  dropped: EntDropped[];
  /** Topics found missing so far. */
  missing: EntTopicRef[];
}

export interface EntReport {
  requested: number;
  planned: number;
  accepted: number;
  dropped: EntDropped[];
  missing: EntTopicRef[];
  cancelled: boolean;
}

export interface EntBankItem {
  subject: EntSubject;
  item: EntItem;
  topic_title: string | null;
  /** A cited source changed or left the notebook; the item is not to be used. */
  stale: boolean;
}

export interface EntGenerateArgs {
  notebookId: string;
  request: EntRequest;
  lang: EntLang;
  medium?: EntMedium;
  /** True when left out: every item must then pass blind verification. */
  verify?: boolean;
  /** Chosen by the caller so the job can be stopped with `entCancel`. */
  requestId: string;
}

function call<T>(command: string, args: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

/** The cost with blind verification (`verify`, true when left out) or without it. */
export const entEstimate = (notebookId: string, request: EntRequest, verify?: boolean) =>
  call<EntEstimate>('ent_estimate', { notebookId, request, verify });
export const entCancel = (requestId: string) => call<null>('ent_cancel', { requestId });
export const entListBank = (notebookId: string) =>
  call<EntBankItem[]>('ent_list_bank', { notebookId });

/** Runs until the job ends; `onProgress` follows every batch. */
export async function entGenerate(
  args: EntGenerateArgs,
  onProgress: (progress: EntProgress) => void,
): Promise<EntReport | null> {
  if (!isTauri()) return null;
  const channel = new Channel<EntProgress>();
  channel.onmessage = onProgress;
  return invoke<EntReport>('ent_generate', { ...args, onEvent: channel });
}
