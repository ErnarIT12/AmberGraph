import { create } from 'zustand';
import i18n, { saveLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n';

/** Tiny in-app router: add route names here and switch on `route` in App. */
export const ROUTES = ['notebooks', 'library', 'graph', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

export const SETTINGS_SECTIONS = ['general', 'appearance', 'ai', 'privacy', 'about'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** The screen "Back" returns to once the user moves to `next`. */
const leaving = (s: { route: Route; from: Route }, next: Route): Route =>
  s.route === next ? s.from : s.route;

interface AppState {
  route: Route;
  settingsSection: SettingsSection;
  language: Language;
  paletteOpen: boolean;
  /** The screen the user was on before this one: where "Back" returns to. */
  from: Route;
  /** Bumps on every `navigate`, even to the screen already open (palette "Go to" resets it). */
  navCount: number;
  navigate: (route: Route) => void;
  /** Returns to the previous screen, or to the notebooks home. */
  goBack: () => void;
  openSettings: (section?: SettingsSection) => void;
  setLanguage: (lang: Language) => void;
  /** Cycles EN → RU → KZ → EN. */
  cycleLanguage: () => void;
  setPaletteOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set, get) => {
  return {
    route: 'notebooks',
    settingsSection: 'general',
    language: i18n.language as Language,
    paletteOpen: false,
    from: 'notebooks',
    navCount: 0,
    navigate: (route) => set((s) => ({ route, from: leaving(s, route), navCount: s.navCount + 1 })),
    goBack: () => set((s) => ({ route: s.from, from: 'notebooks' })),
    openSettings: (section) =>
      set((s) => ({
        route: 'settings',
        from: leaving(s, 'settings'),
        settingsSection: section ?? s.settingsSection,
      })),
    setLanguage: (language) => {
      saveLanguage(language);
      void i18n.changeLanguage(language);
      set({ language });
    },
    cycleLanguage: () => {
      const index = SUPPORTED_LANGUAGES.indexOf(get().language);
      get().setLanguage(SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length]);
    },
    setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  };
});
