import { ClipboardPaste, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import type { Notebook } from '@/lib/api/notebooks';
import { useLibraryStore } from '@/store/library';
import { useNotebooksStore } from '@/store/notebooks';
import { AddLinkField } from '../library/AddLinkField';
import { ImportStatus } from '../library/ImportStatus';
import { PasteTextDialog } from '../library/PasteTextDialog';

/**
 * Sheet listing the library's documents with checkboxes. "Import files…", "Paste text" and the link field add
 * new ones to the library, and they arrive checked. Done saves the whole selection.
 */
export function AddSourcesSheet({
  notebook,
  onClose,
}: {
  notebook: Notebook;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const documents = useLibraryStore((s) => s.documents);
  const importing = useLibraryStore((s) => s.importing);
  const [picked, setPicked] = useState(() => new Set(notebook.sources));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pasting, setPasting] = useState(false);
  const known = useRef(new Set(documents.map((d) => d.id)));

  useEffect(() => {
    const fresh = documents.filter((d) => !known.current.has(d.id)).map((d) => d.id);
    if (fresh.length === 0) return;
    fresh.forEach((id) => known.current.add(id));
    setPicked((current) => new Set([...current, ...fresh]));
  }, [documents]);

  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    const failure = await useNotebooksStore
      .getState()
      .update(notebook.id, { sources: [...picked] });
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        size="sm"
        showTitle
        title={t('notebooks.sources.add')}
        description={t('notebooks.sources.sheetDescription')}
      >
        <div className="flex flex-col gap-3 px-6 pb-4 pt-1">
          <p className="text-callout text-fg-muted">{t('notebooks.sources.sheetDescription')}</p>
          {documents.length === 0 ? (
            <p className="py-4 text-center text-callout text-fg-muted">
              {t('notebooks.sources.libraryEmpty')}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto rounded-control border-[0.5px] border-border-subtle bg-elevated">
              {documents.map((doc) => (
                <li key={doc.id}>
                  <label className="flex min-h-9 items-center gap-2.5 px-3 py-1.5 hover:bg-hover">
                    <input
                      type="checkbox"
                      checked={picked.has(doc.id)}
                      onChange={() => toggle(doc.id)}
                      className="focus-ring size-4 shrink-0 accent-accent"
                    />
                    <span className="min-w-0 flex-1 truncate text-body text-fg">{doc.title}</span>
                    <Badge>{t(`notebooks.sources.kind.${doc.kind}`)}</Badge>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col items-start gap-2">
            <Button
              disabled={importing}
              icon={<Upload size={14} strokeWidth={1.6} aria-hidden="true" />}
              onClick={() => void useLibraryStore.getState().pickAndImport()}
            >
              {t('notebooks.sources.import')}
            </Button>
            <Button
              disabled={importing}
              icon={<ClipboardPaste size={14} strokeWidth={1.6} aria-hidden="true" />}
              onClick={() => setPasting(true)}
            >
              {t('import.text.open')}
            </Button>
            <AddLinkField />
            <ImportStatus align="start" className="empty:hidden" />
          </div>
          <p role="alert" className={error ? 'text-callout text-danger' : 'sr-only'}>
            {error && t(error)}
          </p>
        </div>
        <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
          <DialogClose asChild>
            <Button disabled={saving}>{t('common.cancel')}</Button>
          </DialogClose>
          <Button variant="prominent" disabled={saving} onClick={() => void save()}>
            {t('notebooks.sources.done')}
          </Button>
        </div>
        {pasting && <PasteTextDialog onClose={() => setPasting(false)} />}
      </DialogContent>
    </Dialog>
  );
}
