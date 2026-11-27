import { AppShell } from '@/components/shell/AppShell';
import { Graph } from '@/screens/Graph';
import { Library } from '@/screens/Library';
import { Notebooks } from '@/screens/Notebooks';
import { Settings } from '@/screens/Settings';
import { useAppStore } from '@/store/app';

function Screen() {
  const route = useAppStore((s) => s.route);
  switch (route) {
    case 'notebooks':
      return <Notebooks />;
    case 'library':
      return <Library />;
    case 'graph':
      return <Graph />;
    case 'settings':
      return <Settings />;
  }
}

export default function App() {
  return (
    <AppShell>
      <Screen />
    </AppShell>
  );
}
