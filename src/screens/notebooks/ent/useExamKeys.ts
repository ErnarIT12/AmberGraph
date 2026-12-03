import { useEffect, useRef, type RefObject } from 'react';
import { shortcutOf, takesText, type Shortcut } from './exam';

interface ExamKeys {
  shortcut: (shortcut: Shortcut) => void;
  /** What Escape closes, if anything is open. */
  escape: (() => void) | null;
}

/**
 * The exam's keyboard shortcuts, while `root` is on screen and the focus is in the test (the
 * parent of `root`, header included) or on the page body. Never while a dialog is open or the
 * focus is in a text field or a tool, which have keys of their own.
 */
export function useExamKeys(root: RefObject<HTMLElement | null>, keys: ExamKeys) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !root.current?.getClientRects().length) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target as HTMLElement | null;
      if (target !== document.body && !root.current.parentElement?.contains(target)) return;
      if (event.key === 'Escape') {
        latest.current.escape?.();
        return;
      }
      if (takesText(target) || target?.closest?.('[data-tool]')) return;
      const shortcut = shortcutOf(event);
      if (!shortcut) return;
      // Alt+arrows would otherwise move a radio choice or go back in history.
      event.preventDefault();
      if (!event.repeat || shortcut.type === 'step') latest.current.shortcut(shortcut);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [root]);
}
