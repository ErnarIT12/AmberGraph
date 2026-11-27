import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { useStudioStore } from '@/store/studio';
import { Markdown } from './Markdown';
import { MAX_NOTES } from './noteEntry';

/** The notebook's notes in place of the chat: a reading view with an Edit mode. */
export function NotesView({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [discarding, setDiscarding] = useState(false);
  const editing = draft !== null;
  const dirty = editing && draft !== notebook.notes;

  useEffect(() => heading.current?.focus(), []);

  const save = async () => {
    if (draft === null) return;
    const failed = await useNotebooksStore.getState().update(notebook.id, { notes: draft });
    setError(failed);
    if (!failed) setDraft(null);
  };

  return (
    <section aria-labelledby="notes-title" className="flex h-full min-w-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b-[0.5px] border-border-subtle px-4">
        <Button
          size="sm"
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
          onClick={() =>
            dirty ? setDiscarding(true) : useStudioStore.getState().setNotesOpen(false)
          }
        >
          {t('notebooks.studio.back')}
        </Button>
        <h2
          id="notes-title"
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-headline text-fg outline-none"
        >
          {t('notebooks.notes.title')}
        </h2>
        {discarding ? (
          <>
            <span role="alert" className="text-callout text-fg-muted">
              {t('notebooks.notes.discardQuestion')}
            </span>
            <Button size="sm" onClick={() => setDiscarding(false)}>
              {t('notebooks.notes.keepEditing')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => useStudioStore.getState().setNotesOpen(false)}
            >
              {t('notebooks.notes.discard')}
            </Button>
          </>
        ) : editing ? (
          <>
            <Button size="sm" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" variant="prominent" onClick={() => void save()}>
              {t('notebooks.notes.save')}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={() => setDraft(notebook.notes)}>
            {t('notebooks.notes.edit')}
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {error && (
          <p role="alert" className="mb-3 text-callout text-danger">
            {t(error)}
          </p>
        )}
        {editing ? (
          <textarea
            autoFocus
            value={draft}
            maxLength={MAX_NOTES}
            aria-labelledby="notes-title"
            onChange={(event) => setDraft(event.target.value)}
            className="focus-ring h-full min-h-60 w-full resize-none rounded-control border-[0.5px] border-border bg-btn p-3 text-body text-fg"
          />
        ) : notebook.notes.trim() ? (
          <Markdown reading text={notebook.notes} sources={[]} />
        ) : (
          <p className="text-callout text-fg-muted">{t('notebooks.notes.empty')}</p>
        )}
      </div>
    </section>
  );
}
