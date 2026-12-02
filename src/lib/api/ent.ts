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
