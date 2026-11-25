import { create } from 'zustand';

/** Window chrome state driven by the page that is on screen. */
interface ChromeState {
  /** The page's large title is visible, so the toolbar keeps its own title hidden. */
  titleVisible: boolean;
  /** Content is scrolled beneath the toolbar. */
  scrolled: boolean;
  setTitleVisible: (visible: boolean) => void;
  setScrolled: (scrolled: boolean) => void;
}

export const useChromeStore = create<ChromeState>((set) => ({
  titleVisible: false,
  scrolled: false,
  setTitleVisible: (titleVisible) => set({ titleVisible }),
  setScrolled: (scrolled) => set({ scrolled }),
}));
