import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/TextField';
import { MAX_PASTED_BYTES, pastedTextBytes } from '@/lib/pastedText';
import { useLibraryStore } from '@/store/library';

/** Sheet for saving pasted text as a source. The outcome shows on the page behind it. */
export function PasteTextDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const importing = useLibraryStore((s) => s.importing);
  const unavailable = useLibraryStore((s) => s.unavailable);
  const failure = useLibraryStore((s) => s.importError ?? s.lastImport?.failed[0]?.error ?? null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const tooLarge = pastedTextBytes(text) > MAX_PASTED_BYTES;
  const blocked = text.trim() === '' || tooLarge || importing;

  // Start clean: an earlier import's result must not show inside the sheet.
  useEffect(() => {
    useLibraryStore.getState().dismissImport();
  }, []);

  // Grow with the text; the CSS max height turns the rest into a scroll.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const submit = async () => {
    if (blocked) return;
    if (await useLibraryStore.getState().importText(title.trim(), text)) onClose();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  };

  const message = tooLarge
    ? t('import.text.tooLarge')
    : unavailable
      ? t('import.browser')
      : failure && t(`library.error.${failure}`);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="sm"
        showTitle
        title={t('import.text.title')}
        description={t('import.text.description')}
      >
        <form
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void submit();
          }}
          onKeyDown={onKeyDown}
        >
          <div className="flex flex-col gap-3 px-6 pb-4 pt-3">
            <p className="text-callout text-fg-muted">{t('import.text.description')}</p>
            <TextField
              value={title}
              maxLength={200}
              placeholder={t('import.text.titlePlaceholder')}
              aria-label={t('import.text.titleLabel')}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              ref={area}
              autoFocus
              rows={6}
              value={text}
              placeholder={t('import.text.placeholder')}
              aria-label={t('import.text.label')}
              aria-invalid={tooLarge}
              onChange={(event) => setText(event.target.value)}
              className="focus-ring max-h-72 min-h-36 w-full resize-none overflow-y-auto rounded-control border-[0.5px] border-border bg-btn px-2.5 py-1.5 text-body text-fg shadow-button placeholder:text-fg-faint"
            />
            <div className="flex items-start justify-between gap-3 text-callout">
              <p role="alert" className="min-h-5 text-danger empty:hidden">
                {message}
              </p>
              <p className="ml-auto shrink-0 text-fg-muted" aria-live="off">
                {t('import.text.count', { count: [...text].length })}
              </p>
            </div>
          </div>
          <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
            <DialogClose asChild>
              <Button>{t('common.cancel')}</Button>
            </DialogClose>
            <Button type="submit" variant="prominent" disabled={blocked}>
              {t('import.text.action')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
