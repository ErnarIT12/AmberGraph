import { useEffect, useState, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Toolbar } from './Toolbar';
import { ToolbarSlotProvider } from './ToolbarSlot';

/** Screens made of cards sit on the grouped background; the rest on plain content. */
const GROUPED_ROUTES: readonly Route[] = ['today', 'settings'];

/** Global shortcuts: Ctrl/Cmd+K palette, Ctrl/Cmd+\ sidebar, Ctrl/Cmd+, Settings. */
function useShellShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const state = useAppStore.getState();
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        state.setPaletteOpen(!state.paletteOpen);
      } else if (event.key === '\\') {
        event.preventDefault();
        state.toggleSidebar();
      } else if (event.key === ',') {
        event.preventDefault();
        state.openSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** Desktop shell: floating glass sidebar and a solid content pane under a floating toolbar. */
export function AppShell({ children }: { children: ReactNode }) {
  useShellShortcuts();
  const route = useAppStore((s) => s.route);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  return (
    <TooltipProvider>
      <ToolbarSlotProvider value={slot}>
        <div className="flex h-full gap-(--shell-gap) p-(--shell-gap) text-fg">
          <Sidebar />
          <div
            className={cn(
              'relative min-w-0 flex-1 overflow-hidden rounded-card border-[0.5px] border-border-subtle bg-(--pane-bg) shadow-pane',
              GROUPED_ROUTES.includes(route)
                ? '[--pane-bg:var(--bg-grouped)]'
                : '[--pane-bg:var(--bg-panel)]',
            )}
          >
            <main key={route} className="absolute inset-0">
              {children}
            </main>
            <Toolbar slotRef={setSlot} />
          </div>
        </div>
        <CommandPalette />
      </ToolbarSlotProvider>
    </TooltipProvider>
  );
}
