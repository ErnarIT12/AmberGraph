import { BookOpenText, CalendarDays, Layers, ListChecks, Network } from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';
import type { StudioKind } from '@/lib/api/studio';

export const KIND_ICONS: Record<StudioKind, ComponentType<LucideProps>> = {
  quiz: ListChecks,
  flashcards: Layers,
  mindmap: Network,
  plan: CalendarDays,
  theory: BookOpenText,
};
