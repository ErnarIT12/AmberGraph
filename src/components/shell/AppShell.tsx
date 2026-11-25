import { useEffect, useState, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';
import { CommandPalette } from './CommandPalette';
import { RightPanel } from './RightPanel';
import { Sidebar } from './Sidebar';
import { Toolbar } from './Toolbar';

/** Screens made of grouped lists sit on the grouped background; the rest on plain content. */
const GROUPED_ROUTES: readonly Route[] = ['home', 'settings'];

/** Global shortcuts: Ctrl/Cmd+K opens the palette, Ctrl/Cmd+\ toggles the sidebar. */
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** Desktop shell: floating glass sidebar, content pane with a toolbar, optional inspector. */
export function AppShell({ children }: { children: ReactNode }) {
  useShellShortcuts();
  const route = useAppStore((s) => s.route);
  // Remember which route the scroll offset belongs to, so a new screen starts unscrolled.
  const [scroll, setScroll] = useState({ route, scrolled: false });
  const scrolled = scroll.route === route && scroll.scrolled;
  const grouped = GROUPED_ROUTES.includes(route);

  return (
    <TooltipProvider>
      <div className="flex h-full gap-(--shell-gap) p-(--shell-gap) text-fg">
        <Sidebar />
        <div
          className={cn(
            'relative min-w-0 flex-1 overflow-hidden rounded-card border-[0.5px] border-border-subtle bg-(--pane-bg) shadow-pane',
            grouped ? '[--pane-bg:var(--bg-grouped)]' : '[--pane-bg:var(--bg-panel)]',
          )}
        >
          <Toolbar scrolled={scrolled} />
          <main
            key={route}
            onScroll={(event) => setScroll({ route, scrolled: event.currentTarget.scrollTop > 4 })}
            className="absolute inset-0 overflow-y-auto pt-(--toolbar-h)"
          >
            {children}
          </main>
        </div>
        <RightPanel />
      </div>
      <CommandPalette />
    </TooltipProvider>
  );
}
