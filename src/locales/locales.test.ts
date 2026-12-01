import { assert, describe, expect, it } from 'vitest';
import en from './en/common.json';
import ru from './ru/common.json';
import kk from './kk/common.json';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

type Messages = { [key: string]: string | Messages };

function flatten(obj: Messages, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
  );
}

function placeholders(message: string): Set<string> {
  // i18next allows a formatter after the name, as in {{count, number}}.
  return new Set(
    Array.from(message.matchAll(/{{\s*-?\s*([^,{}]+?)(?:,[^{}]*)?\s*}}/g), (match) =>
      match[1].trim(),
    ),
  );
}

const english = new Map(flatten(en));
const locales = [
  { name: 'en', messages: english, forms: ['one', 'other'] },
  { name: 'ru', messages: new Map(flatten(ru)), forms: ['one', 'few', 'many', 'other'] },
  { name: 'kk', messages: new Map(flatten(kk)), forms: ['one', 'other'] },
];
const pluralFamilies = new Set(
  locales.flatMap(({ messages }) =>
    [...messages.keys()]
      .filter((key) => PLURAL_SUFFIX.test(key))
      .map((key) => key.replace(PLURAL_SUFFIX, '')),
  ),
);

describe('locales', () => {
  const translations = locales.filter(({ name }) => name !== 'en');

  it.each(translations)('$name has the same non-plural keys as en', ({ messages }) => {
    const ordinaryKeys = (entries: Map<string, string>) =>
      [...entries.keys()].filter((key) => !PLURAL_SUFFIX.test(key)).sort();
    expect(ordinaryKeys(messages)).toEqual(ordinaryKeys(english));
  });

  it.each(locales)('$name defines all required plural forms', ({ messages, forms }) => {
    for (const family of pluralFamilies) {
      for (const form of forms) {
        const key = `${family}_${form}`;
        expect(messages.has(key), key).toBe(true);
      }
    }
  });

  it.each(translations)('$name uses the same placeholder names as en', ({ messages }) => {
    for (const [key, message] of messages) {
      // Locale-specific forms such as Russian _few correspond to English _other.
      const reference = english.get(key) ?? english.get(key.replace(PLURAL_SUFFIX, '_other'));
      assert.isDefined(reference, key);
      expect(placeholders(message), key).toEqual(placeholders(reference));
    }
  });
});
