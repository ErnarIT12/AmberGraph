import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/TextField';
import { useNotebooksStore } from '@/store/notebooks';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-callout font-medium text-fg">{label}</span>
      {children}
    </label>
  );
}

/** Sheet asking for a title, and optionally a goal and an exam date. */
export function NewNotebookSheet() {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [exam, setExam] = useState('');
  const [busy, setBusy] = useState(false);
  const unavailable = useNotebooksStore((s) => s.unavailable);
  const error = useNotebooksStore((s) => s.error);
  const close = () => useNotebooksStore.getState().setCreating(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const { create, open, setCreating } = useNotebooksStore.getState();
    const notebook = await create(title, goal, exam || null);
    setBusy(false);
    if (notebook) {
      setCreating(false);
      void open(notebook.id);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent
        size="sm"
        showTitle
        title={t('notebooks.new')}
        description={t('notebooks.sheet.description')}
      >
        <form onSubmit={(event) => void submit(event)} autoComplete="off">
          <div className="flex flex-col gap-3 px-6 pb-4 pt-1">
            <p className="text-callout text-fg-muted">{t('notebooks.sheet.description')}</p>
            <Field label={t('notebooks.sheet.title')}>
              <TextField
                autoFocus
                value={title}
                placeholder={t('notebooks.sheet.titlePlaceholder')}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <Field label={t('notebooks.sheet.goal')}>
              <TextField
                value={goal}
                placeholder={t('notebooks.sheet.goalPlaceholder')}
                onChange={(event) => setGoal(event.target.value)}
              />
            </Field>
            <Field label={t('notebooks.sheet.exam')}>
              <TextField
                type="date"
                value={exam}
                onChange={(event) => setExam(event.target.value)}
              />
            </Field>
            <p
              role="alert"
              className={unavailable || error ? 'text-callout text-danger' : 'sr-only'}
            >
              {unavailable ? t('notebooks.unavailable') : error && t(error)}
            </p>
          </div>
          <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
            <DialogClose asChild>
              <Button disabled={busy}>{t('common.cancel')}</Button>
            </DialogClose>
            <Button type="submit" variant="prominent" disabled={!title.trim() || busy}>
              {t('notebooks.sheet.create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
