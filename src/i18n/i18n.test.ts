import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';

describe('plurals', () => {
  it('uses Russian plural forms', async () => {
    await i18n.changeLanguage('ru');
    expect(i18n.t('notebooks.sources.count', { count: 1 })).toContain('источник');
    expect(i18n.t('notebooks.sources.count', { count: 3 })).toContain('источника');
    expect(i18n.t('notebooks.sources.count', { count: 5 })).toContain('источников');
    expect(i18n.t('notebooks.sources.count', { count: 21 })).toContain('источник');
  });

  it('uses English plural forms', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('notebooks.sources.count', { count: 1 })).toBe('1 source');
    expect(i18n.t('notebooks.sources.count', { count: 2 })).toBe('2 sources');
  });
});
