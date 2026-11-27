import { create } from 'zustand';
import i18n, { saveLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n';
import { DEMO_DUE, isDemo } from '@/lib/demo';

/** Tiny in-app router: add route names here and switch on `route` in App. */
export const ROUTES = ['notebooks', 'today', 'library', 'review', 'graph', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

/** Screens the app can open on. */
export const START_ROUTES = ['today', 'library'] as const satisfies readonly Route[];
export type StartRoute = (typeof START_ROUTES)[number];

export const SETTINGS_SECTIONS = ['general', 'appearance', 'ai', 'privacy', 'about'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const START_ROUTE_STORAGE_KEY = 'amber.startRoute';

function readStartRoute(): StartRoute {
  try {
    const saved = localStorage.getItem(START_ROUTE_STORAGE_KEY);
    if ((START_ROUTES as readonly string[]).includes(saved ?? '')) return saved as StartRoute;
  } catch {
    /* storage unavailable */
  }
  return 'today';
}

/** The screen "Back" returns to once the user moves to `next`. */
const leaving = (s: { route: Route; from: Route }, next: Route): Route =>
  s.route === next ? s.from : s.route;

interface AppState {
  route: Route;
  settingsSection: SettingsSection;
  startRoute: StartRoute;
  language: Language;
  paletteOpen: boolean;
  /** Concepts due now, kept by the session store from the review queue (12 in demo mode). */
  dueCount: number;
  /** The screen the user was on before this one: where "Back" returns to. */
  from: Route;
  /** Bumps on every `navigate`, even to the screen already open (palette "Go to" resets it). */
  navCount: number;
  navigate: (route: Route) => void;
  /** Returns to the previous screen, or to the notebooks home. */
  goBack: () => void;
  openSettings: (section?: SettingsSection) => void;
  setStartRoute: (route: StartRoute) => void;
  setLanguage: (lang: Language) => void;
  /** Cycles EN → RU → KZ → EN. */
  cycleLanguage: () => void;
  setPaletteOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set, get) => {
  const startRoute = readStartRoute();
  return {
    route: startRoute,
    settingsSection: 'general',
    startRoute,
    language: i18n.language as Language,
    paletteOpen: false,
    dueCount: isDemo() ? DEMO_DUE : 0,
    from: 'notebooks',
    navCount: 0,
    navigate: (route) =>
      set((s) => ({ route, from: leaving(s, route), navCount: s.navCount + 1 })),
    goBack: () => set((s) => ({ route: s.from, from: 'notebooks' })),
    openSettings: (section) =>
      set((s) => ({
        route: 'settings',
        from: leaving(s, 'settings'),
        settingsSection: section ?? s.settingsSection,
      })),
    setStartRoute: (next) => {
      try {
        localStorage.setItem(START_ROUTE_STORAGE_KEY, next);
      } catch {
        /* storage unavailable */
      }
      set({ startRoute: next });
    },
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
