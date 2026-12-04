import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import { notebookErrorKey, type Source } from './notebooks';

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

export type EntPoints = 0 | 1 | 2;
export type EntMode = 'subject_drill' | 'topic_practice';

export interface EntTaskResult {
  task_id: string;
  answer: EntAnswer;
  points: EntPoints;
  elapsed_ms: number;
  flagged: boolean;
}

export interface EntPauses {
  count: number;
  total_ms: number;
}

export interface EntAttempt {
  schema: 1;
  subject: EntSubject;
  mode: EntMode;
  /** Unix milliseconds, UTC. */
  started: number;
  finished: number;
  items: { item: EntItem; results: EntTaskResult[] }[];
  /** The session it came from; null in attempts saved without one. */
  id: string | null;
  /** The time allowed; null for an untimed test. */
  limit_ms: number | null;
  pauses: EntPauses;
}

export type EntItemType = EntContent['kind'];
export type EntLang = EntItem['lang'];
/** `second` is the list for schools whose language of instruction is not the subject's. */
export type EntMedium = 'native' | 'second';

export type EntRequest =
  | { mode: 'full' }
  /**
   * `count` items (1 to 60), taking the chosen types in turn, on the official topics with the
   * ids in `topics` (from the list of the subject and medium, none twice), or on all of them.
   */
  | { mode: 'practice'; types: EntItemType[]; count: number; topics?: string[] };

export interface EntSubjectInfo {
  /** The official topics in list order, titled as the generator and the preview title them. */
  topics: EntTopicRef[];
  /** Tasks of the full blueprint. */
  tasks: number;
  /** The types the blueprint has, in the order of a test. */
  types: { kind: EntItemType; tasks: number }[];
}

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
  /** The verifier found it to be about something else than the topic it was written for. */
  | 'off_topic'
  /** The verifier refused or answered unreadably: neither passed nor failed. */
  | 'unchecked'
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

/** Follows every batch; none arrives once the job is cancelled. */
export interface EntProgress {
  batch: number;
  batches: number;
  /** Items saved so far. */
  accepted: number;
  /** Items dropped in this batch. */
  dropped: EntDropped[];
  /** Topics found missing so far, as in `EntReport.missing`. */
  missing: EntTopicRef[];
}

export interface EntReport {
  requested: number;
  planned: number;
  accepted: number;
  dropped: EntDropped[];
  /**
   * Official topics without any passage in the sources, and topics the model called
   * unsupported, or only wrote off-topic items for (a check that needs `verify`), when no item
   * was written for them. Topics no slot reached are not judged yet: absence here promises
   * nothing.
   */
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
  /** `provider` and `model` of the estimate the student agreed to; the whole job uses them. */
  provider: string;
  model: string;
  /** Chosen by the caller so the job can be stopped with `entCancel`. */
  requestId: string;
}

export interface EntTestRequest {
  lang: EntLang;
  medium?: EntMedium;
  /** Allows items that did not pass blind verification. */
  unverified?: boolean;
  /** Whether the test has a deadline; when left out, only a drill has one. */
  timed?: boolean;
  test:
    | { mode: 'subject_drill' }
    /** `count` items (1 to 60) of the types in turn; every topic when `topics` is left out. */
    | { mode: 'topic_practice'; types: EntItemType[]; count: number; topics?: string[] }
    /** A practice of these bank items (1 to 60), such as the ones missed before. */
    | { mode: 'items'; ids: string[] };
}

export interface EntPreview {
  subject: EntSubject;
  items: number;
  tasks: number;
  maximum: number;
  /** Chosen items that did not pass blind verification. */
  unverified: number;
  limit_ms: number | null;
  /** A drill with every task of the blueprint. */
  full: boolean;
  /** `missing` counts the items of a type that were asked for and the bank does not have. */
  types: { kind: EntItemType; items: number; tasks: number; missing: number }[];
  /** Official topics asked for that have no usable item. */
  missing_topics: EntTopicRef[];
  /** Asked-for item ids that cannot be used. */
  missing_ids: string[];
}

export interface EntTaskView {
  id: string;
  answer: EntAnswer | null;
  flagged: boolean;
  elapsed_ms: number;
  /** Only for an answered task in practice, which it closes. */
  reveal?: {
    key: EntAnswer;
    points: EntPoints;
    explanation: string;
    cites: EntItem['cites'];
  };
}

export type EntContentView =
  | { kind: 'single'; stem: string; options: FourOptions }
  | {
      kind: 'context';
      stimulus: string;
      questions: { id: string; stem: string; options: FourOptions }[];
    }
  | { kind: 'matching'; stem: string; left: [string, string]; right: FourOptions }
  | { kind: 'multiple'; stem: string; options: [...FourOptions, string, string] };

export interface EntItemView {
  id: string;
  topic: string;
  topic_title: string | null;
  verified: boolean;
  content: EntContentView;
  /** One per question of a context block, otherwise one with the item's id. */
  tasks: EntTaskView[];
}

export interface EntSessionView {
  id: string;
  subject: EntSubject;
  mode: EntMode;
  lang: EntLang | null;
  started: number;
  limit_ms: number | null;
  remaining_ms: number | null;
  /** Unix milliseconds; null while paused or untimed. */
  deadline: number | null;
  paused: boolean;
  pauses: EntPauses;
  tasks: number;
  answered: number;
  /** Empty while paused. */
  items: EntItemView[];
}

export type EntOpen = { state: 'open'; session: EntSessionView };
/** Submitted. A call that arrives after the deadline ends here and changes no answer. */
export type EntFinished = { state: 'finished'; attempt: number };
export type EntSession =
  | EntOpen
  | EntFinished
  | { state: 'none' }
  /** The session file cannot be used; it can only be discarded. */
  | { state: 'damaged' };

export interface EntScore {
  score: number;
  maximum: number;
}

export interface EntVerdict extends EntScore {
  /** The subject's threshold, which is set for the full test. */
  threshold: number;
  full: boolean;
  /** Only for a full drill. */
  passed: boolean | null;
  /** Some item did not pass blind verification. */
  unverified: boolean;
}

export type EntReviewStates = Record<string, 'can_add' | 'in_review' | 'no_source'>;

export interface EntAttemptDetail {
  attempt: EntAttempt;
  results: EntResults;
  /** The state of every task below its maximum, by task id. */
  review: EntReviewStates;
}

export interface EntResults extends EntVerdict {
  types: (EntScore & { kind: EntItemType })[];
  topics: (EntScore & { topic: string; title: string | null })[];
  tasks: {
    task_id: string;
    item_id: string;
    points: EntPoints;
    maximum: 1 | 2;
    elapsed_ms: number;
    skipped: boolean;
    slow: boolean;
  }[];
  /** Items with a task that did not get full points. */
  missed: string[];
}

export interface EntAttemptSummary extends EntVerdict {
  /** The number `entGetAttempt` takes. */
  attempt: number;
  subject: EntSubject;
  mode: EntMode;
  started: number;
  finished: number;
  limit_ms: number | null;
  pauses: EntPauses;
}

const ENT_ERRORS: readonly string[] = ['session_open', 'no_items'];

/** The i18n key of the message for a rejected ENT command. */
export function entErrorKey(error: unknown): string {
  return typeof error === 'string' && ENT_ERRORS.includes(error)
    ? `ent.error.${error}`
    : notebookErrorKey(error);
}

function call<T>(command: string, args: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

/** The official topics of a subject, titled in `lang`, and the size of its full test. */
export const entSubjectInfo = (subject: EntSubject, lang: EntLang, medium?: EntMedium) =>
  call<EntSubjectInfo>('ent_subject_info', { subject, lang, medium });
/** What `request` would give, without starting it. */
export const entPreviewTest = (notebookId: string, request: EntTestRequest) =>
  call<EntPreview>('ent_preview_test', { notebookId, request });
/** Fails with `session_open` while the notebook has a session, with `no_items` on an empty test. */
export const entStartTest = (notebookId: string, request: EntTestRequest) =>
  call<EntOpen>('ent_start_test', { notebookId, request });
export const entSession = (notebookId: string) => call<EntSession>('ent_session', { notebookId });
/** An empty selection clears the answer. */
export const entAnswer = (notebookId: string, taskId: string, answer: EntAnswer) =>
  call<EntOpen | EntFinished>('ent_answer', { notebookId, taskId, answer });
export const entFlag = (notebookId: string, taskId: string, flagged: boolean) =>
  call<EntOpen | EntFinished>('ent_flag', { notebookId, taskId, flagged });
/** Adds the time the task was on screen since the last report. */
export const entRecordTime = (notebookId: string, taskId: string, elapsedMs: number) =>
  call<EntOpen | EntFinished>('ent_record_time', {
    notebookId,
    taskId,
    elapsedMs: Math.max(0, Math.round(elapsedMs)),
  });
export const entPause = (notebookId: string) =>
  call<EntOpen | EntFinished>('ent_pause', { notebookId });
export const entResume = (notebookId: string) =>
  call<EntOpen | EntFinished>('ent_resume', { notebookId });
export const entSubmit = (notebookId: string) => call<EntFinished>('ent_submit', { notebookId });
export const entDiscard = (notebookId: string) => call<null>('ent_discard', { notebookId });
/** Newest first. */
export const entListAttempts = (notebookId: string) =>
  call<EntAttemptSummary[]>('ent_list_attempts', { notebookId });
export const entGetAttempt = (notebookId: string, attempt: number) =>
  call<EntAttemptDetail>('ent_get_attempt', { notebookId, attempt });

export const entAddToReview = (notebookId: string, attempt: number, taskIds: string[]) =>
  call<EntReviewStates>('ent_add_to_review', { notebookId, attempt, taskIds });

/**
 * The cost with blind verification (`verify`, true when left out) or without it, on the default
 * model. `medium` says which topic list the request's `topics` come from.
 */
export const entEstimate = (
  notebookId: string,
  request: EntRequest,
  verify?: boolean,
  medium?: EntMedium,
) => call<EntEstimate>('ent_estimate', { notebookId, request, verify, medium });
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
