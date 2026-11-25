import { create } from 'zustand';
import i18n, { saveLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n';

/** Tiny in-app router: add route names here and switch on `route` in App. */
export const ROUTES = ['home', 'library', 'review', 'graph', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

interface AppState {
  route: Route;
  language: Language;
  sidebarOpen: boolean;
  rightPanelOpen: boolean;
  paletteOpen: boolean;
  /** Cards due today. Stays 0 until the FSRS queue exists. */
  dueCount: number;
  navigate: (route: Route) => void;
  setLanguage: (lang: Language) => void;
  /** Cycles EN → RU → KZ → EN. */
  cycleLanguage: () => void;
  toggleSidebar: () => void;
  toggleRightPanel: () => void;
  setPaletteOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  route: 'home',
  language: i18n.language as Language,
  sidebarOpen: true,
  rightPanelOpen: false,
  paletteOpen: false,
  dueCount: 0,
  navigate: (route) => set({ route }),
  setLanguage: (language) => {
    saveLanguage(language);
    void i18n.changeLanguage(language);
    set({ language });
  },
  cycleLanguage: () => {
    const index = SUPPORTED_LANGUAGES.indexOf(get().language);
    get().setLanguage(SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length]);
  },
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));
