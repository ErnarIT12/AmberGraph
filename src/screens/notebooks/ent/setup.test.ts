import { describe, expect, it } from 'vitest';
import type { EntItemType, EntPreview } from '@/lib/api/ent';
import { canAsk, composeRequest, defaultSettings, isShort, mediumOf, testRequest } from './setup';

const ALL: EntItemType[] = ['single', 'context', 'matching', 'multiple'];
const drill = defaultSettings('ru');
const practice = { ...drill, mode: 'practice' as const };

/** Items of each type in the mathematics blueprint: 36 items, 40 tasks. */
const BLUEPRINT: Record<EntItemType, number> = { single: 25, context: 1, matching: 5, multiple: 5 };

/** The preview of a mathematics drill from a bank that lacks `missing` items. */
const preview = (missing: Partial<Record<EntItemType, number>>): EntPreview => {
  const types = ALL.map((kind) => {
    const items = BLUEPRINT[kind] - (missing[kind] ?? 0);
    return {
      kind,
      items,
      tasks: kind === 'context' ? items * 5 : items,
      missing: missing[kind] ?? 0,
    };
  });
  const tasks = types.reduce((sum, type) => sum + type.tasks, 0);
  return {
    subject: 'mathematics',
    items: types.reduce((sum, type) => sum + type.items, 0),
    tasks,
    maximum: tasks,
    unverified: 0,
    limit_ms: null,
    full: tasks === 40,
    types,
    missing_topics: [],
    missing_ids: [],
  };
};

describe('settings', () => {
  it('starts in Kazakh for a Kazakh interface, else in Russian', () => {
    expect(defaultSettings('kk').lang).toBe('kk');
    expect(defaultSettings('en').lang).toBe('ru');
  });

  it('takes the second topic list only for subjects that have one', () => {
    const second = { ...drill, second: true };
    expect(mediumOf(second, 'kazakh_language')).toBe('second');
    expect(mediumOf(second, 'mathematics')).toBe('native');
    expect(mediumOf(drill, 'kazakh_language')).toBe('native');
  });

  it('asks for a drill with its timer and check switches', () => {
    expect(testRequest({ ...drill, timed: false, verify: false }, 'mathematics', ALL)).toEqual({
      lang: 'ru',
      medium: 'native',
      unverified: true,
      timed: false,
      test: { mode: 'subject_drill' },
    });
  });

  it('asks for an untimed practice of the chosen types the subject has', () => {
    const chosen = { ...practice, types: ['multiple', 'single'] as EntItemType[], topics: ['3'] };
    expect(testRequest(chosen, 'mathematics', ['single', 'context', 'multiple'])).toMatchObject({
      timed: false,
      test: { mode: 'topic_practice', types: ['single', 'multiple'], count: 10, topics: ['3'] },
    });
  });

  it('needs a type and a topic for a practice', () => {
    expect(canAsk(drill, [])).toBe(true);
    expect(canAsk(practice, ALL)).toBe(true);
    expect(canAsk({ ...practice, types: [] }, ALL)).toBe(false);
    expect(canAsk({ ...practice, topics: [] }, ALL)).toBe(false);
    expect(canAsk({ ...practice, types: ['matching'] }, ['single'])).toBe(false);
  });
});

describe('composing', () => {
  const asked = (types: EntItemType[], count: number) => ({ mode: 'practice', types, count });

  it('is needed only when the bank misses something', () => {
    expect(isShort(preview({}))).toBe(false);
    expect(isShort(preview({ single: 1 }))).toBe(true);
  });

  it('asks a drill with 39 of 40 tasks for the one item it lacks', () => {
    const short = preview({ multiple: 1 });
    expect(short.tasks).toBe(39);
    expect(composeRequest(drill, short, ALL)).toEqual(asked(['multiple'], 1));
  });

  it('asks a drill with 34 of 40 tasks for as many of each missing type as the worst one', () => {
    const short = preview({ single: 3, matching: 2, multiple: 1 });
    expect(short.tasks).toBe(34);
    expect(composeRequest(drill, short, ALL)).toEqual(asked(['single', 'matching', 'multiple'], 9));
  });

  it('asks for a missing context block too', () => {
    const short = preview({ context: 1 });
    expect(short.tasks).toBe(35);
    expect(composeRequest(drill, short, ALL)).toEqual(asked(['context'], 1));
    expect(composeRequest(drill, preview({ context: 1, single: 1 }), ALL)).toEqual(
      asked(['single', 'context'], 2),
    );
  });

  it('asks for the whole blueprint when that is no more: an empty bank, a widely short one', () => {
    expect(composeRequest(drill, preview(BLUEPRINT), ALL)).toEqual({ mode: 'full' });
    // The second one would be 34 items, but 17 of them context blocks of five tasks.
    for (const missing of [
      { single: 18, matching: 1 },
      { single: 17, context: 1 },
    ]) {
      expect(composeRequest(drill, preview(missing), ALL)).toEqual({ mode: 'full' });
    }
  });

  it('asks for the blueprint of reading literacy, whose context blocks differ in size', () => {
    const short: EntPreview = {
      ...preview({}),
      subject: 'reading_literacy',
      types: [{ kind: 'context', items: 2, tasks: 5, missing: 1 }],
    };
    expect(composeRequest(drill, short, ['context'])).toEqual({ mode: 'full' });
  });

  it('asks a practice for its missing types in turn, within the limit of a request', () => {
    expect(composeRequest(practice, preview({ single: 4, multiple: 2 }), ALL)).toEqual(
      asked(['single', 'multiple'], 8),
    );
    const many = composeRequest(
      { ...practice, count: 30, topics: ['1'] },
      preview({ single: 25, context: 1, matching: 5 }),
      ALL,
    );
    expect(many).toMatchObject({ count: 60, topics: ['1'] });
  });
});
