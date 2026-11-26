import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { isHttpUrl } from '@/lib/path';
import { useLibraryStore } from '@/store/library';

/**
 * Adds a web page to the library. The address is checked here for the obvious mistakes; the
 * outcome (progress, errors) shows in `ImportStatus`.
 */
export function AddLinkField({ autoFocus = false }: { autoFocus?: boolean }) {
  const { t } = useTranslation();
  const importing = useLibraryStore((s) => s.importing);
  const [url, setUrl] = useState('');
  const [invalid, setInvalid] = useState(false);
  const hintId = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isHttpUrl(url)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (await useLibraryStore.getState().importUrl(url.trim())) setUrl('');
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      onClick={(event) => event.stopPropagation()}
      className="flex w-full max-w-md flex-col gap-1.5 text-left"
    >
      <div className="flex gap-2">
        <TextField
          type="url"
          inputMode="url"
          autoFocus={autoFocus}
          value={url}
          disabled={importing}
          placeholder={t('import.link.placeholder')}
          aria-label={t('import.link.label')}
          aria-invalid={invalid}
          aria-describedby={hintId}
          onChange={(event) => {
            setUrl(event.target.value);
            setInvalid(false);
          }}
        />
        <Button type="submit" disabled={importing || url.trim() === ''}>
          {t('import.link.action')}
        </Button>
      </div>
      <p
        id={hintId}
        role={invalid ? 'alert' : undefined}
        className={invalid ? 'text-callout text-danger' : 'text-callout text-fg-muted'}
      >
        {invalid ? t('import.link.invalid') : t('import.link.note')}
      </p>
    </form>
  );
}
