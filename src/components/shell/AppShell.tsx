import { useEffect, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { useAppStore } from '@/store/app';
import { CommandPalette } from './CommandPalette';
import { Header } from './Header';
import { Ribbon } from './Ribbon';
import { RightPanel } from './RightPanel';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';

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

/** Desktop shell: ribbon, sidebar, header, main, right panel and status bar. */
export function AppShell({ children }: { children: ReactNode }) {
  useShellShortcuts();
  return (
    <TooltipProvider>
      <div className="flex h-full flex-col bg-app text-fg">
        <div className="flex min-h-0 flex-1">
          <Ribbon />
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col bg-panel">
            <Header />
            <main className="relative min-h-0 flex-1 overflow-y-auto">{children}</main>
          </div>
          <RightPanel />
        </div>
        <StatusBar />
      </div>
      <CommandPalette />
    </TooltipProvider>
  );
}
