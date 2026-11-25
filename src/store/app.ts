import { create } from 'zustand';
import i18n, { saveLanguage, type Language } from '@/i18n';

/** Tiny in-app router: add route names here and switch on `route` in App. */
export type Route = 'home';

interface AppState {
  route: Route;
  language: Language;
  navigate: (route: Route) => void;
  setLanguage: (lang: Language) => void;
}

export const useAppStore = create<AppState>((set) => ({
  route: 'home',
  language: i18n.language as Language,
  navigate: (route) => set({ route }),
  setLanguage: (language) => {
    saveLanguage(language);
    void i18n.changeLanguage(language);
    set({ language });
  },
}));
