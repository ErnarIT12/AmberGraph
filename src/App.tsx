import { AppShell } from '@/components/shell/AppShell';
import { Graph } from '@/screens/Graph';
import { Home } from '@/screens/Home';
import { Library } from '@/screens/Library';
import { Review } from '@/screens/Review';
import { Settings } from '@/screens/Settings';
import { useAppStore } from '@/store/app';

function Screen() {
  const route = useAppStore((s) => s.route);
  switch (route) {
    case 'home':
      return <Home />;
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
