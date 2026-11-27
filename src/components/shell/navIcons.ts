import type { ComponentType } from 'react';
import { BookOpen, Network, NotebookPen, Settings } from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import type { Route } from '@/store/app';

export const NAV_ICONS: Record<Route, ComponentType<LucideProps>> = {
  notebooks: NotebookPen,
  today: NotebookPen,
  library: BookOpen,
  review: NotebookPen,
  graph: Network,
  settings: Settings,
};
