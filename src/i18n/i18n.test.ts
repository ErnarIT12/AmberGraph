import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';

describe('plurals', () => {
  it('uses Russian plural forms', async () => {
    await i18n.changeLanguage('ru');
    expect(i18n.t('home.cards', { count: 1 })).toContain('карточка');
    expect(i18n.t('home.cards', { count: 3 })).toContain('карточки');
    expect(i18n.t('home.cards', { count: 5 })).toContain('карточек');
    expect(i18n.t('home.cards', { count: 21 })).toContain('карточка');
  });

  it('uses English plural forms', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('home.cards', { count: 1 })).toBe('1 card due today');
    expect(i18n.t('home.cards', { count: 2 })).toBe('2 cards due today');
  });
});
