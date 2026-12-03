import { describe, expect, it } from 'vitest';
import type { EntItemType, EntPreview } from '@/lib/api/ent';
import { canAsk, composeRequest, defaultSettings, isShort, mediumOf, testRequest } from './setup';

const ALL: EntItemType[] = ['single', 'context', 'matching', 'multiple'];
const drill = defaultSettings('ru');
const practice = { ...drill, mode: 'practice' as const };

const preview = (items: number, missing: Partial<Record<EntItemType, number>>): EntPreview => ({
  subject: 'mathematics',
  items,
  tasks: items,
  maximum: items,
  unverified: 0,
  limit_ms: null,
  full: false,
  types: ALL.map((kind) => ({ kind, items: 0, tasks: 0, missing: missing[kind] ?? 0 })),
  missing_topics: [],
  missing_ids: [],
});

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
  it('is needed only when the bank misses something', () => {
    expect(isShort(preview(5, {}))).toBe(false);
    expect(isShort(preview(5, { single: 1 }))).toBe(true);
  });

  it('asks for the whole blueprint of a drill from an empty or widely short bank', () => {
    expect(composeRequest(drill, preview(0, { single: 25 }), ALL)).toEqual({ mode: 'full' });
    expect(composeRequest(drill, preview(9, { single: 2, matching: 1 }), ALL)).toEqual({
      mode: 'full',
    });
    expect(composeRequest(drill, preview(9, { context: 5 }), ALL)).toEqual({ mode: 'full' });
  });

  it('asks only for the missing items when a drill lacks one type', () => {
    expect(composeRequest(drill, preview(30, { matching: 3 }), ALL)).toEqual({
      mode: 'practice',
      types: ['matching'],
      count: 3,
    });
  });

  it('asks a practice for its missing types in turn, within the limit of a request', () => {
    expect(composeRequest(practice, preview(4, { single: 4, multiple: 2 }), ALL)).toEqual({
      mode: 'practice',
      types: ['single', 'multiple'],
      count: 8,
    });
    const many = composeRequest(
      { ...practice, count: 30, topics: ['1'] },
      preview(0, { single: 30, context: 30, matching: 30 }),
      ALL,
    );
    expect(many).toMatchObject({ count: 60, topics: ['1'] });
  });
});
