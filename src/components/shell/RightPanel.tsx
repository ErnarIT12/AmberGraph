import { Quote, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { useAppStore } from '@/store/app';

/** Collapsed by default; will hold sources, citations and context for the current session. */
export function RightPanel() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.rightPanelOpen);
  const toggle = useAppStore((s) => s.toggleRightPanel);
  return (
    <aside
      aria-label={t('rightPanel.title')}
      data-open={open}
      inert={!open}
      className={`shrink-0 overflow-hidden bg-sidebar transition-[width] duration-150 ease-out ${
        open ? 'w-(--right-w) border-l border-border-subtle' : 'w-0'
      }`}
    >
      <div className="flex h-full w-(--right-w) flex-col">
        <div className="flex h-(--header-h) shrink-0 items-center justify-between border-b border-border-subtle pl-4 pr-2">
          <h2 className="text-md font-semibold tracking-tight text-fg">{t('rightPanel.title')}</h2>
          <IconButton
            label={t('rightPanel.close')}
            icon={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={toggle}
          />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <Quote size={20} strokeWidth={1.75} aria-hidden="true" className="text-fg-faint" />
          <p className="text-sm text-fg-muted">{t('rightPanel.empty')}</p>
        </div>
      </div>
    </aside>
  );
}
