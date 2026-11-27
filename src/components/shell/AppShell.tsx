import { useEffect, useState, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/app';
import { useNotebooksStore } from '@/store/notebooks';
import { CommandPalette } from './CommandPalette';
import { ToolbarSlotProvider } from './ToolbarSlot';
import { TopBar } from './TopBar';

/** Global shortcuts: Ctrl/Cmd+K palette, Ctrl/Cmd+, Settings. */
function useShellShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const state = useAppStore.getState();
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        state.setPaletteOpen(!state.paletteOpen);
      } else if (event.key === ',') {
        event.preventDefault();
        state.openSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/**
 * Desktop shell: a top bar over one solid pane. An open notebook brings its own header and
 * floating panels, so it gets neither the bar nor the pane.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  useShellShortcuts();
  const route = useAppStore((s) => s.route);
  // The notebook view needs the notebook itself; until it is in the list, home (with its bar) shows.
  const inNotebook =
    useNotebooksStore((s) => s.notebooks.some((n) => n.id === s.openId)) && route === 'notebooks';
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  return (
    <TooltipProvider>
      <ToolbarSlotProvider value={slot}>
        <a
          href="#main"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById('main')?.focus();
          }}
          className="focus-ring glass-chip fixed left-4 top-2 z-50 -translate-y-16 rounded-full px-4 py-1.5 text-callout text-fg focus:translate-y-0"
        >
          {t('shell.skip')}
        </a>
        <div className="flex h-full flex-col text-fg">
          {!inNotebook && <TopBar slotRef={setSlot} />}
          <main
            id="main"
            key={route}
            tabIndex={-1}
            className={cn(
              'relative min-h-0 flex-1 outline-none',
              inNotebook
                ? ''
                : 'mx-(--shell-gap) mb-(--shell-gap) overflow-hidden rounded-card border-[0.5px] border-border-subtle bg-(--pane-bg) shadow-pane',
              route === 'settings'
                ? '[--pane-bg:var(--bg-grouped)]'
                : '[--pane-bg:var(--bg-panel)]',
            )}
          >
            {children}
          </main>
        </div>
        <CommandPalette />
      </ToolbarSlotProvider>
    </TooltipProvider>
  );
}
