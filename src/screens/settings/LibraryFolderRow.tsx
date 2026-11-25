import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { GroupRow } from '@/components/ui/Group';
import { middleTruncate } from '@/lib/path';
import { isTauri } from '@/lib/tauri';
import { useLibraryStore } from '@/store/library';

const PATH_CHARS = 52;

/** Settings row: where the library lives, with a folder picker. */
export function LibraryFolderRow() {
  const { t } = useTranslation();
  const vault = useLibraryStore((s) => s.vault);
  const error = useLibraryStore((s) => s.vaultError);
  const changeVault = useLibraryStore((s) => s.changeVault);
  const desktop = isTauri();

  useEffect(() => {
    if (desktop && !useLibraryStore.getState().vault) void useLibraryStore.getState().load();
  }, [desktop]);

  return (
    <GroupRow>
      <div className="min-w-0 flex-1">
        <p className="text-body text-fg">{t('settings.library.label')}</p>
        <p className="text-callout text-fg-muted" title={vault ?? undefined}>
          {vault ? middleTruncate(vault, PATH_CHARS) : t('settings.library.unavailable')}
        </p>
        {error && (
          <p role="alert" className="mt-0.5 text-callout text-danger">
            {t(`library.error.${error}`)}
          </p>
        )}
      </div>
      <Button disabled={!desktop} onClick={() => void changeVault()}>
        {t('settings.library.change')}
      </Button>
    </GroupRow>
  );
}
