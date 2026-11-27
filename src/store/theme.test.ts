import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY, readStoredMode, useThemeStore, watchSystemTheme } from './theme';

type Listener = () => void;

function mockSystemTheme(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<Listener>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return dark;
    },
    addEventListener: (_: string, fn: Listener) => listeners.add(fn),
    removeEventListener: (_: string, fn: Listener) => listeners.delete(fn),
  }));
  window.matchMedia = globalThis.matchMedia;
  return {
    set(next: boolean) {
      dark = next;
      listeners.forEach((fn) => fn());
    },
  };
}

describe('theme store', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    useThemeStore.getState().setMode('dark');
    localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('applies the theme to <html> and persists the choice', () => {
    useThemeStore.getState().setMode('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(useThemeStore.getState().resolved).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(readStoredMode()).toBe('light');
  });

  it('defaults to light for unknown or missing stored values', () => {
    expect(readStoredMode()).toBe('light');
    localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(readStoredMode()).toBe('light');
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    expect(readStoredMode()).toBe('system');
  });

  it('keeps working when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => useThemeStore.getState().setMode('light')).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(readStoredMode()).toBe('light');
    vi.restoreAllMocks();
  });

  it('resolves "system" from prefers-color-scheme and follows changes', () => {
    const system = mockSystemTheme(false);
    const stop = watchSystemTheme();

    useThemeStore.getState().setMode('system');
    expect(useThemeStore.getState().mode).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('light');

    system.set(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(useThemeStore.getState().resolved).toBe('dark');

    stop();
    system.set(false);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('ignores OS changes while an explicit theme is chosen', () => {
    const system = mockSystemTheme(true);
    const stop = watchSystemTheme();
    useThemeStore.getState().setMode('light');
    system.set(false);
    system.set(true);
    expect(document.documentElement.dataset.theme).toBe('light');
    stop();
  });
});
