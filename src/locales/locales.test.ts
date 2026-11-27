import { describe, expect, it } from 'vitest';
import en from './en/common.json';
import ru from './ru/common.json';
import kk from './kk/common.json';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function flatten(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object'
      ? flatten(value as Record<string, unknown>, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

const baseKeys = (obj: Record<string, unknown>) =>
  [...new Set(flatten(obj).map((k) => k.replace(PLURAL_SUFFIX, '')))].sort();

describe('locales', () => {
  const reference = baseKeys(en);

  it.each([
    ['ru', ru],
    ['kk', kk],
  ])('%s has the same keys as en', (_name, json) => {
    expect(baseKeys(json)).toEqual(reference);
  });

  it('ru defines all Russian plural forms', () => {
    for (const form of ['one', 'few', 'many', 'other']) {
      expect(flatten(ru)).toContain(`notebooks.sources.count_${form}`);
    }
  });

  it('kk defines one/other plural forms', () => {
    expect(flatten(kk)).toEqual(
      expect.arrayContaining(['notebooks.sources.count_one', 'notebooks.sources.count_other']),
    );
  });
});
