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

// A name, optionally with a formatter, as in {{count, number}}.
const PLACEHOLDER = /{{\s*-?\s*([^\s,{}][^,{}]*?)\s*(?:,\s*([^{}]*?))?\s*}}/g;

/** Maps each placeholder name to its sorted, normalised spellings, formatter included. */
function placeholders(message: string): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const [, name, format] of message.matchAll(PLACEHOLDER)) {
    const spelling = format === undefined ? name : `${name}, ${format}`;
    found.set(name, (found.get(name) ?? new Set()).add(spelling));
  }
  return new Map([...found].map(([name, spellings]) => [name, [...spellings].sort()]));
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

  it.each(locales)('$name defines exactly its plural forms', ({ messages, forms }) => {
    for (const family of pluralFamilies) {
      const actual = [...messages.keys()].filter(
        (key) => PLURAL_SUFFIX.test(key) && key.replace(PLURAL_SUFFIX, '') === family,
      );
      // No dictionary uses _zero, so it counts as an extra form.
      expect(actual.sort(), family).toEqual(forms.map((form) => `${family}_${form}`).sort());
    }
  });

  it.each(locales)('$name has no stray braces', ({ messages }) => {
    // No message needs a literal brace.
    for (const [key, message] of messages) {
      expect(message.replace(PLACEHOLDER, ''), key).not.toMatch(/[{}]/);
    }
  });

  it.each(locales)('$name uses the same placeholders as en', ({ name, messages }) => {
    for (const [key, message] of messages) {
      const plural = PLURAL_SUFFIX.test(key);
      // Every plural form is checked against en _other, which shows all the family's values.
      const reference = english.get(plural ? key.replace(PLURAL_SUFFIX, '_other') : key);
      assert.isDefined(reference, key);
      const expected = placeholders(reference);
      const actual = placeholders(message);
      // en and kk use _one only for exactly 1, so it may spell the number out.
      // ru also uses _one for 21, 31, …, so it has to keep {{count}}.
      if (plural && key.endsWith('_one') && name !== 'ru' && !actual.has('count')) {
        expected.delete('count');
      }
      expect(actual, key).toEqual(expected);
    }
  });
});
