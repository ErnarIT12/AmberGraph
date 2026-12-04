import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import { AI_ERRORS } from './ai';
import type { EntSubject } from './ent';
import { isLibraryError } from './errors';

export interface Notebook {
  id: string;
  title: string;
  goal: string;
  /** `YYYY-MM-DD`, or null when there is no exam. */
  exam_date: string | null;
  ent_subject?: EntSubject;
  /** Library document ids. */
  sources: string[];
  /** Sources the student switched off for the tutor and Studio; a subset of `sources`. */
  excluded_sources: string[];
  /** What the tutor learned about how the student likes to study. */
  preferences: string[];
  /** Body of `notebook.md`. */
  notes: string;
  path: string;
  /** ISO UTC timestamp. */
  created: string;
  /** ISO UTC timestamp of the newest change in the notebook's folder. */
  updated: string;
}

export interface NotebookPatch {
  title?: string;
  goal?: string;
  exam_date?: string | null;
  ent_subject?: EntSubject | null;
  sources?: string[];
  excluded_sources?: string[];
  preferences?: string[];
  notes?: string;
}

/** `tutor` asks and guides; `reference` answers directly from the sources. */
export type ChatMode = 'tutor' | 'reference';

export interface ChatSummary {
  id: string;
  title: string;
  mode: ChatMode;
  /** ISO UTC timestamp. */
  created: string;
}

/** A chat with the notebook it belongs to. */
export interface RecentChat {
  notebook_id: string;
  notebook_title: string;
  chat: ChatSummary;
}

/** A passage the tutor cites as `[n]`; offsets are UTF-16 units in the full text of the note. */
export interface Source {
  n: number;
  document_id: string;
  title: string;
  quote: string;
  start_utf16: number;
  end_utf16: number;
  /** The pages of a book the passage starts and ends on; absent where none are marked. */
  page?: number;
  page_end?: number;
}

export interface Turn {
  role: 'user' | 'tutor';
  text: string;
  sources: Source[];
}

export interface Chat extends ChatSummary {
  turns: Turn[];
}

export type TutorEvent =
  | { type: 'sources'; items: Source[] }
  | { type: 'delta'; text: string }
  | { type: 'done'; stop_reason: string }
  | { type: 'error'; error: string };

export interface EmbeddingStatus {
  model: string;
  downloaded: boolean;
  bytes_total: number;
  chunks_total: number;
  chunks_embedded: number;
}

/** Progress of a model download (bytes) or of an indexing run (chunks). */
export type EmbeddingEvent =
  { type: 'progress'; done: number; total: number } | { type: 'done'; cancelled: boolean };

const NOTEBOOK_ERRORS = [
  'not_found',
  'invalid_input',
  'model',
  'download',
  'busy',
  'has_chats',
  'no_passages',
  'unreadable_answer',
  'refused',
] as const;

/**
 * The i18n key of the message for a rejected notebook command: its own codes first, then the
 * library codes, then the AI codes; anything else is generic.
 */
export function notebookErrorKey(error: unknown): string {
  if (typeof error !== 'string') return 'notebooks.error.unknown';
  if ((NOTEBOOK_ERRORS as readonly string[]).includes(error)) return `notebooks.error.${error}`;
  if (isLibraryError(error)) return `library.error.${error}`;
  if ((AI_ERRORS as readonly string[]).includes(error)) return `settings.ai.error.${error}`;
  return 'notebooks.error.unknown';
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const listNotebooks = () => call<Notebook[]>('list_notebooks');
export const createNotebook = (title: string) => call<Notebook>('create_notebook', { title });
export const updateNotebook = (id: string, patch: NotebookPatch) =>
  call<Notebook>('update_notebook', { id, patch });
export const listChats = (notebookId: string) => call<ChatSummary[]>('list_chats', { notebookId });
/** The newest chats across all notebooks, newest first; `limit` is 1 to 50. */
export const listRecentChats = (limit: number) =>
  call<RecentChat[]>('list_recent_chats', { limit });
export const loadChat = (notebookId: string, chatId: string) =>
  call<Chat>('load_chat', { notebookId, chatId });
export const deleteChat = (notebookId: string, chatId: string) =>
  call<null>('delete_chat', { notebookId, chatId });
export const embeddingStatus = () => call<EmbeddingStatus>('embedding_status');
export const cancelEmbeddings = () => call<null>('cancel_embeddings');

export interface TutorRequest {
  notebookId: string;
  /** Null starts a new chat. */
  chatId: string | null;
  message: string;
  /** Null lets the backend use every source that is not excluded. */
  sourceIds: string[] | null;
  /** Null keeps the chat's mode (tutor for a new chat). */
  mode: ChatMode | null;
  /** Chosen by the caller so the reply can be cancelled with `cancelChat` from the first event. */
  requestId: string;
}

/**
 * Sends a message and streams the tutor's reply through `onEvent`. Resolves with the chat
 * (new or existing) once the reply has ended; rejects with an error code if it could not start.
 */
export async function tutorSend(
  request: TutorRequest,
  onEvent: (event: TutorEvent) => void,
): Promise<ChatSummary | null> {
  if (!isTauri()) return null;
  const channel = new Channel<TutorEvent>();
  channel.onmessage = onEvent;
  return invoke<ChatSummary>('tutor_send', { ...request, onEvent: channel });
}

async function withProgress(
  command: string,
  onEvent: (event: EmbeddingEvent) => void,
): Promise<null> {
  if (!isTauri()) return null;
  const channel = new Channel<EmbeddingEvent>();
  channel.onmessage = onEvent;
  return invoke<null>(command, { onProgress: channel });
}

export const downloadEmbeddingModel = (onEvent: (event: EmbeddingEvent) => void) =>
  withProgress('download_embedding_model', onEvent);
export const indexEmbeddings = (onEvent: (event: EmbeddingEvent) => void) =>
  withProgress('index_embeddings', onEvent);
