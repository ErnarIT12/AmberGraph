import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'amber.theme';
export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];

const DARK_QUERY = '(prefers-color-scheme: dark)';

function isThemeMode(value: string | null): value is ThemeMode {
  return value !== null && (THEME_MODES as readonly string[]).includes(value);
}

export function readStoredMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  return 'system';
}

function storeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    /* storage unavailable */
  }
}

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'dark';
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? systemTheme() : mode;
}

function applyTheme(theme: ResolvedTheme): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
}

interface ThemeState {
  mode: ThemeMode;
  /** The theme actually on screen (system mode resolved). */
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  /** Re-resolves the current mode, e.g. after the OS theme changed. */
  refresh: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => {
  const mode = readStoredMode();
  const resolved = resolveTheme(mode);
  applyTheme(resolved);
  return {
    mode,
    resolved,
    setMode: (next) => {
      storeMode(next);
      const theme = resolveTheme(next);
      applyTheme(theme);
      set({ mode: next, resolved: theme });
    },
    refresh: () => {
      const theme = resolveTheme(get().mode);
      applyTheme(theme);
      set({ resolved: theme });
    },
  };
});

/** Follows the OS colour scheme while mode is "system". Returns a cleanup function. */
export function watchSystemTheme(): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DARK_QUERY);
  const onChange = () => {
    if (useThemeStore.getState().mode === 'system') useThemeStore.getState().refresh();
  };
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
