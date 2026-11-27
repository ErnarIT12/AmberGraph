import { BookOpen, Network, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore } from '@/store/app';

const ICON = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

/** Library, Graph and Settings as labelled icon buttons; `only` limits which are shown. */
export function NavButtons({ only }: { only?: ReadonlyArray<'library' | 'graph' | 'settings'> }) {
  const { t } = useTranslation();
  const navigate = useAppStore((s) => s.navigate);
  const openSettings = useAppStore((s) => s.openSettings);
  const show = (id: 'library' | 'graph' | 'settings') => !only || only.includes(id);
  return (
    <>
      {show('library') && (
        <IconButton
          label={t('nav.library')}
          icon={<BookOpen {...ICON} />}
          onClick={() => navigate('library')}
        />
      )}
      {show('graph') && (
        <IconButton
          label={t('nav.graph')}
          icon={<Network {...ICON} />}
          onClick={() => navigate('graph')}
        />
      )}
      {show('settings') && (
        <IconButton
          label={t('nav.settings')}
          shortcut={[modKeyLabel(), ',']}
          icon={<Settings {...ICON} />}
          onClick={() => openSettings()}
        />
      )}
    </>
  );
}
