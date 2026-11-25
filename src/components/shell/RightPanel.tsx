import { Quote, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/app';

/** Inspector: collapsed by default; a floating glass panel like the sidebar when open. */
export function RightPanel() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.rightPanelOpen);
  const toggle = useAppStore((s) => s.toggleRightPanel);
  return (
    <aside
      aria-label={t('rightPanel.title')}
      data-open={open}
      inert={!open}
      className={cn(
        'shrink-0 transition-[width,margin,opacity,translate,visibility] duration-320 ease-spring',
        open
          ? 'visible w-(--right-w) opacity-100'
          : 'invisible -ml-(--shell-gap) w-0 translate-x-3 opacity-0',
      )}
    >
      <div className="glass flex h-full w-(--right-w) flex-col rounded-panel">
        <div className="flex h-(--toolbar-h) shrink-0 items-center justify-between pl-4 pr-3">
          <h2 className="text-title3 text-fg">{t('rightPanel.title')}</h2>
          <IconButton
            label={t('rightPanel.close')}
            icon={<X size={16} strokeWidth={1.6} aria-hidden="true" />}
            onClick={toggle}
          />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 pb-12 text-center">
          <Quote size={20} strokeWidth={1.6} aria-hidden="true" className="text-fg-faint" />
          <p className="text-body text-fg-muted">{t('rightPanel.empty')}</p>
        </div>
      </div>
    </aside>
  );
}
