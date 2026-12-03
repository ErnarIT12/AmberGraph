import type {
  EntItemType,
  EntLang,
  EntMedium,
  EntPreview,
  EntRequest,
  EntSubject,
  EntTestRequest,
} from '@/lib/api/ent';

/** The compulsory subjects first, then the profile ones. */
export const SUBJECTS: readonly EntSubject[] = [
  'history_of_kazakhstan',
  'reading_literacy',
  'mathematical_literacy',
  'mathematics',
  'physics',
  'informatics',
  'geography',
  'biology',
  'chemistry',
  'foreign_language_english',
  'foreign_language_german',
  'foreign_language_french',
  'world_history',
  'fundamentals_of_law',
  'kazakh_language',
  'russian_language',
  'kazakh_literature',
  'russian_literature',
];

/** Subjects with a second topic list, for schools that teach in another language. */
const TWO_LISTS: readonly EntSubject[] = [
  'kazakh_language',
  'russian_language',
  'kazakh_literature',
  'russian_literature',
];
export const hasSecondList = (subject: EntSubject) => TWO_LISTS.includes(subject);

export const PRACTICE_COUNTS = [5, 10, 15, 20, 30] as const;
const MAX_PRACTICE = 60;

export interface Settings {
  mode: 'drill' | 'practice';
  lang: EntLang;
  /** The topic list for schools that teach in another language. */
  second: boolean;
  timed: boolean;
  /** Only items that passed the second, blind check. */
  verify: boolean;
  /** Task types of a practice; null is all the subject has. */
  types: EntItemType[] | null;
  /** Items of a practice. */
  count: number;
  /** Topics of a practice; null is all of them. */
  topics: string[] | null;
}

export const defaultSettings = (uiLanguage: string): Settings => ({
  mode: 'drill',
  lang: uiLanguage === 'kk' ? 'kk' : 'ru',
  second: false,
  timed: true,
  verify: true,
  types: null,
  count: 10,
  topics: null,
});

export function mediumOf(settings: Settings, subject: EntSubject): EntMedium {
  return settings.second && hasSecondList(subject) ? 'second' : 'native';
}

/** The chosen practice types that the subject has, in its order. */
export const practiceTypes = (settings: Settings, available: EntItemType[]) =>
  available.filter((kind) => settings.types?.includes(kind) ?? true);

/** Something to ask for: a practice needs a type and a topic. */
export const canAsk = (settings: Settings, available: EntItemType[]) =>
  settings.mode === 'drill' ||
  (practiceTypes(settings, available).length > 0 && settings.topics?.length !== 0);

function practice(settings: Settings, available: EntItemType[]) {
  return {
    types: practiceTypes(settings, available),
    count: settings.count,
    ...(settings.topics ? { topics: settings.topics } : {}),
  };
}

export function testRequest(
  settings: Settings,
  subject: EntSubject,
  available: EntItemType[],
): EntTestRequest {
  const drill = settings.mode === 'drill';
  return {
    lang: settings.lang,
    medium: mediumOf(settings, subject),
    unverified: !settings.verify,
    timed: drill && settings.timed,
    test: drill
      ? { mode: 'subject_drill' }
      : { mode: 'topic_practice', ...practice(settings, available) },
  };
}

/** Tasks of one item; only reading literacy has context blocks of other sizes. */
const tasksOf = (kind: EntItemType) => (kind === 'context' ? 5 : 1);

/** The bank cannot give everything that was asked for. */
export const isShort = (preview: EntPreview) => preview.types.some((type) => type.missing > 0);

/**
 * What to generate when the bank is short. A request takes its types in turn, so asking for the
 * missing ones means as many of each as the worst-off one lacks. A drill asks for that while it
 * is less than the whole blueprint, in items and in tasks, else for the blueprint.
 */
export function composeRequest(
  settings: Settings,
  preview: EntPreview,
  available: EntItemType[],
): EntRequest {
  const missing = preview.types.filter((type) => type.missing > 0);
  const types = missing.map((type) => type.kind);
  const count = Math.max(0, ...missing.map((type) => type.missing)) * missing.length;
  if (settings.mode === 'drill') {
    const items = preview.types.reduce((sum, type) => sum + type.items + type.missing, 0);
    const tasks = preview.types.reduce(
      (sum, type) => sum + type.tasks + type.missing * tasksOf(type.kind),
      0,
    );
    const asked = (count / missing.length) * types.reduce((sum, kind) => sum + tasksOf(kind), 0);
    // The context blocks of reading literacy have 2, 3 and 5 questions, and a practice request
    // cannot say which one it wants.
    const unsized = preview.subject === 'reading_literacy' && types.includes('context');
    return count > 0 && count < items && asked < tasks && !unsized
      ? { mode: 'practice', types, count }
      : { mode: 'full' };
  }
  const asked = practice(settings, available);
  if (count === 0) return { mode: 'practice', ...asked };
  return { mode: 'practice', ...asked, types, count: Math.min(MAX_PRACTICE, count) };
}
