import { useEffect, useMemo, useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import { prepareNote } from '@/lib/noteText';
import { useLibraryStore, type OpenNote } from '@/store/library';

/** Reading view: Literata at 16/1.65, plain text, the cited passage highlighted and in view. */
export function NoteReader({ note }: { note: OpenNote }) {
  const { t } = useTranslation();
  const closeNote = useLibraryStore((s) => s.closeNote);
  const markRef = useRef<HTMLElement>(null);

  const view = useMemo(
    () => (note.text === null ? null : prepareNote(note.text, note.citation)),
    [note.text, note.citation],
  );

  useEffect(() => {
    markRef.current?.scrollIntoView?.({ block: 'center' });
  }, [view]);

  return (
    <Page>
      <ToolbarActions>
        <ToolbarButton
          onClick={closeNote}
          aria-label={t('library.note.back')}
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
        >
          {t('nav.library')}
        </ToolbarButton>
      </ToolbarActions>
      <PageHeader title={note.title || t('library.note.untitled')} />
      {note.error && <p className="text-callout text-danger">{t(`library.error.${note.error}`)}</p>}
      {view && (
        <article className="max-w-[68ch] whitespace-pre-wrap font-serif text-reading text-fg">
          {view.range ? (
            <>
              {view.body.slice(0, view.range.start)}
              <mark ref={markRef} className="rounded-thumb bg-accent-soft text-fg">
                {view.body.slice(view.range.start, view.range.end)}
              </mark>
              {view.body.slice(view.range.end)}
            </>
          ) : (
            view.body
          )}
        </article>
      )}
    </Page>
  );
}
