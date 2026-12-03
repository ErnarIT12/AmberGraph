import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import type { Concept } from './concepts';
import type { Source } from './notebooks';

export const STUDIO_KINDS = ['quiz', 'flashcards', 'mindmap', 'plan', 'theory'] as const;
export type StudioKind = (typeof STUDIO_KINDS)[number];

export interface StudioSummary {
  id: string;
  kind: StudioKind;
  title: string;
  /** ISO UTC timestamp. */
  created: string;
}

export interface QuizQuestion {
  kind: 'mcq' | 'short';
  prompt: string;
  options?: string[];
  answer_index?: number;
  answer?: string;
  explanation: string;
  /** Numbers `n` of the item's sources. */
  cites: number[];
}

export interface FlashCard {
  front: string;
  back: string;
  cites: number[];
}

export interface MindNode {
  title: string;
  children?: MindNode[];
}

export interface PlanDay {
  /** `YYYY-MM-DD`. */
  date: string;
  focus: string;
  tasks: string[];
}

/** What the student has done with an item; the shape depends on the kind. */
export interface QuizProgress {
  score: number;
  total: number;
}
export interface FlashcardsProgress {
  /** Indexes of the cards kept as concepts. */
  kept: number[];
}
export interface PlanProgress {
  /** Ticked tasks as `"day.task"`, both counted from 0. */
  done: string[];
}

interface ItemBase {
  id: string;
  title: string;
  topic: string | null;
  created: string;
  sources: Source[];
}

export type StudioItem = ItemBase &
  (
    | { kind: 'quiz'; data: { questions: QuizQuestion[] }; progress: QuizProgress | null }
    | { kind: 'flashcards'; data: { cards: FlashCard[] }; progress: FlashcardsProgress | null }
    | { kind: 'mindmap'; data: { root: MindNode }; progress: null }
    | { kind: 'plan'; data: { days: PlanDay[] }; progress: PlanProgress | null }
    | { kind: 'theory'; data: { title: string; markdown: string }; progress: null }
  );

export type StudioProgress = QuizProgress | FlashcardsProgress | PlanProgress;

export interface GenerateRequest {
  notebookId: string;
  kind: StudioKind;
  /** Required for theory notes. */
  topic: string | null;
  /** Questions or cards; null for the other kinds. */
  count: number | null;
  /** Null lets the backend use every source that is not excluded; empty fails with `no_passages`. */
  sourceIds: string[] | null;
  /** Chosen by the caller so the run can be stopped with `cancelChat`. */
  requestId: string;
}

export interface QuizVerdict {
  correct: boolean;
  feedback: string;
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

function localDate(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const studioGenerate = (request: GenerateRequest) =>
  call<StudioItem>('studio_generate', { ...request, today: localDate(new Date()) });

export const listStudio = (notebookId: string) =>
  call<StudioSummary[]>('list_studio', { notebookId });
export const loadStudioItem = (notebookId: string, itemId: string) =>
  call<StudioItem>('load_studio_item', { notebookId, itemId });
export const deleteStudioItem = (notebookId: string, itemId: string) =>
  call<null>('delete_studio_item', { notebookId, itemId });
export const updateStudioProgress = (
  notebookId: string,
  itemId: string,
  progress: StudioProgress,
) => call<null>('update_studio_progress', { notebookId, itemId, progress });
export const keepFlashcards = (notebookId: string, itemId: string, indexes: number[]) =>
  call<Concept[]>('keep_flashcards', { notebookId, itemId, indexes });
export const checkQuizAnswer = (
  notebookId: string,
  itemId: string,
  index: number,
  answer: string,
) => call<QuizVerdict>('check_quiz_answer', { notebookId, itemId, index, answer });
