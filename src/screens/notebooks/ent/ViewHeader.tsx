import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { useEntStore } from '@/store/ent';
import { leaveView } from './leaveView';

/**
 * Back, the title, and whatever the view puts at the end of the bar. Back closes the view for
 * the chat unless `back` says where it leads.
 */
export function ViewHeader({
  id,
  title,
  back,
  children,
}: {
  id: string;
  title: string;
  back?: { label: string; onClick: () => void };
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b-[0.5px] border-border-subtle px-3 py-2">
      <IconButton
        label={back?.label ?? t('notebooks.studio.back')}
        icon={<ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />}
        onClick={
          back?.onClick ??
          (() => {
            useEntStore.getState().hide(id);
            leaveView();
          })
        }
      />
      <h2
        id="ent-title"
        tabIndex={-1}
        className="min-w-24 flex-1 truncate text-headline text-fg outline-none"
      >
        {title}
      </h2>
      {children}
    </div>
  );
}
