import { AppShell } from '@/components/shell/AppShell';
import { Graph } from '@/screens/Graph';
import { Library } from '@/screens/Library';
import { Notebooks } from '@/screens/Notebooks';
import { Review } from '@/screens/Review';
import { Settings } from '@/screens/Settings';
import { Today } from '@/screens/Today';
import { useAppStore } from '@/store/app';

function Screen() {
  const route = useAppStore((s) => s.route);
  switch (route) {
    case 'notebooks':
      return <Notebooks />;
    case 'today':
      return <Today />;
    case 'library':
      return <Library />;
    case 'review':
      return <Review />;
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
