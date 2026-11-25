import { Home } from '@/screens/Home';
import { useAppStore } from '@/store/app';

export default function App() {
  const route = useAppStore((s) => s.route);
  switch (route) {
    case 'home':
      return <Home />;
  }
}
