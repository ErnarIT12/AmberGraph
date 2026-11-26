import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';

export type Rating = 'again' | 'hard' | 'good' | 'easy';
export const RATINGS: readonly Rating[] = ['again', 'hard', 'good', 'easy'];

export type Verdict = 'correct' | 'partial' | 'incorrect';

export interface Check {
  verdict: Verdict;
  feedback: string;
  covered: string[];
  missing: string[];
  misconception: string | null;
  hint: string | null;
}

/** Due times (Unix seconds) each rating would give if rated now. */
export interface Intervals {
  again: number;
  hard: number;
  good: number;
  easy: number;
}

function call<T>(command: string, args: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

/** Rejects with an error code string; the session then falls back to self-check. */
export const checkExplanation = (conceptId: string, answer: string, hints: string[]) =>
  call<Check>('check_explanation', { conceptId, answer, hints });
export const previewReview = (cardId: string) => call<Intervals>('preview_review', { cardId });
export const recordReview = (cardId: string, reviewId: string, rating: Rating) =>
  call<unknown>('record_review', { cardId, reviewId, rating });
