import { Command } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Shortcut } from '@/components/ui/Kbd';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore } from '@/store/app';

/** The Commands capsule (Ctrl/Cmd+K) shown at the right end of every top bar. */
export function PaletteButton() {
  const { t } = useTranslation();
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  return (
    <button
      type="button"
      onClick={() => setPaletteOpen(true)}
      aria-label={t('header.palette.open')}
      className="focus-ring glass-chip flex h-8 shrink-0 items-center gap-2 rounded-full pl-3 pr-2 text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
    >
      <Command size={14} strokeWidth={1.6} aria-hidden="true" />
      <span className="hidden sm:inline">{t('header.palette.label')}</span>
      <Shortcut keys={[modKeyLabel(), 'K']} />
    </button>
  );
}
