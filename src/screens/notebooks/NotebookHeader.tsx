import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { JobsIndicator } from '@/components/shell/JobsIndicator';
import { NavButtons } from '@/components/shell/NavButtons';
import { PaletteButton } from '@/components/shell/PaletteButton';
import { IconButton } from '@/components/ui/IconButton';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { GoalBar } from './GoalBar';

/** Thin header of an open notebook: back, mark, title, goal and exam; Graph and Settings on the right. */
export function NotebookHeader({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const close = useNotebooksStore((s) => s.close);
  return (
    <header className="shrink-0 px-4 pb-2 pt-2">
      <div className="flex h-9 items-center gap-3">
        <IconButton
          label={t('notebooks.back')}
          icon={<ChevronLeft size={18} strokeWidth={1.8} aria-hidden="true" />}
          onClick={close}
        />
        <span aria-hidden="true" className="flex shrink-0">
          <Logo variant="mark" />
        </span>
        <h1 className="min-w-0 flex-1 truncate text-title2 text-fg">{notebook.title}</h1>
        <JobsIndicator />
        <NavButtons only={['graph', 'settings']} />
        <PaletteButton />
      </div>
      <GoalBar notebook={notebook} />
    </header>
  );
}
