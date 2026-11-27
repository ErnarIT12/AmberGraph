import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ScanText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import { Button } from '@/components/ui/Button';
import { prepareNote, segmentNote, type NoteMark } from '@/lib/noteText';
import { videoIdOf } from '@/lib/youtube';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore, type OpenNote } from '@/store/library';
import { ConceptChips } from './concepts/ConceptChips';
import { ConceptPanel } from './concepts/ConceptPanel';
import { ConsentSheet } from './concepts/ConsentSheet';
import { NoteText } from './concepts/NoteText';
import { scrollToMark } from './concepts/scroll';

const FLASH_MS = 1400;

/**
 * Reading view: Literata at 16/1.65, plain text, the cited passage highlighted and in view.
 * Finding concepts adds a review panel beside the text; confirmed concepts are underlined.
 */
export function NoteReader({ note }: { note: OpenNote }) {
  const { t } = useTranslation();
  const closeNote = useLibraryStore((s) => s.closeNote);
  const articleRef = useRef<HTMLElement>(null);
  const findRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [flashId, setFlashId] = useState<string | null>(null);

  const extraction = useConceptsStore((s) => s.extraction);
  const conceptMarks = useConceptsStore((s) => s.marks[note.id]);
  const draft = useConceptsStore((s) => s.draft);
  const added = useConceptsStore((s) => s.added);

  const hasDraft = draft?.document_id === note.id;
  const panelOpen =
    extraction.documentId === note.id &&
    (extraction.status === 'running' ||
      extraction.status === 'review' ||
      extraction.status === 'saving' ||
      extraction.status === 'error');
  const { items, selectedKey, selectOrigin } = extraction;

  useEffect(() => {
    const { loadDraft, loadMarks, loadConcepts, reset } = useConceptsStore.getState();
    void loadDraft(note.id);
    void loadMarks(note.id);
    void loadConcepts();
    return reset;
  }, [note.id]);

  const isVideo = useLibraryStore((s) =>
    s.documents.some((d) => d.id === note.id && d.kind === 'youtube'),
  );
  const videoId = useMemo(
    () => (isVideo && note.text !== null ? videoIdOf(note.text) : null),
    [isVideo, note.text],
  );

  const view = useMemo(
    () => (note.text === null ? null : prepareNote(note.text, note.citation)),
    [note.text, note.citation],
  );

  const { marks, titles } = useMemo(() => {
    const list: NoteMark[] = [];
    const names: Record<string, string> = {};
    if (panelOpen) {
      for (const { candidate } of items) {
        list.push({ id: candidate.key, start: candidate.start, end: candidate.end });
      }
    } else {
      for (const mark of conceptMarks ?? []) {
        list.push({ id: mark.concept_id, start: mark.start, end: mark.end });
        names[mark.concept_id] = mark.title;
      }
    }
    return { marks: list, titles: names };
  }, [panelOpen, items, conceptMarks]);

  const segments = useMemo(() => (view ? segmentNote(view, marks) : []), [view, marks]);

  useEffect(() => {
    articleRef.current?.querySelector('[data-citation]')?.scrollIntoView?.({ block: 'center' });
  }, [view]);

  // When the panel closes (added, discarded, dismissed), focus returns to the toolbar button.
  useEffect(() => {
    if (wasOpen.current && !panelOpen) findRef.current?.focus();
    wasOpen.current = panelOpen;
  }, [panelOpen]);

  // Choosing a row brings its passage into view; choosing a passage only moves the list.
  useEffect(() => {
    if (panelOpen && selectedKey && selectOrigin === 'row') {
      scrollToMark(articleRef.current, selectedKey);
    }
  }, [panelOpen, selectedKey, selectOrigin]);

  useEffect(() => {
    if (!flashId) return;
    const timer = setTimeout(() => setFlashId(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flashId]);

  const jumpToConcept = (conceptId: string) => {
    scrollToMark(articleRef.current, conceptId);
    setFlashId(conceptId);
  };

  const title = note.title || t('library.note.untitled');
  const canFind = note.text !== null && !panelOpen;

  return (
    <div className="flex h-full">
      <ToolbarActions>
        <ToolbarButton
          onClick={closeNote}
          aria-label={t('library.note.back')}
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
        >
          {t('nav.library')}
        </ToolbarButton>
        {canFind && (
          <Button
            ref={findRef}
            icon={<ScanText size={16} strokeWidth={1.6} aria-hidden="true" />}
            onClick={() => {
              const { openDraft, plan } = useConceptsStore.getState();
              if (hasDraft) openDraft();
              else void plan(note.id);
            }}
          >
            {hasDraft
              ? t('concepts.review', { total: draft.candidates.length })
              : t('concepts.find')}
          </Button>
        )}
      </ToolbarActions>
      <div className="h-full min-w-0 flex-1">
        <Page>
          <PageHeader title={title}>
            {added?.documentId === note.id && (
              <p role="status" className="mt-1 text-body text-fg-muted">
                {t('concepts.added', { count: added.count })}
              </p>
            )}
            {!panelOpen && <ConceptChips marks={conceptMarks ?? []} onJump={jumpToConcept} />}
          </PageHeader>
          {note.error && (
            <p className="text-callout text-danger">{t(`library.error.${note.error}`)}</p>
          )}
          {view && (
            <NoteText
              ref={articleRef}
              segments={segments}
              kind={panelOpen ? 'candidate' : 'concept'}
              selectedId={selectedKey}
              flashId={flashId}
              titles={titles}
              videoId={videoId}
              onSelect={(id) => useConceptsStore.getState().select(id, 'text')}
            />
          )}
        </Page>
      </div>
      {panelOpen && <ConceptPanel />}
      <ConsentSheet title={title} />
    </div>
  );
}
