import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Notebook } from '@/lib/api/notebooks';
import { useEntStore } from '@/store/ent';
import { useEntResults, type ResultsState } from '@/store/entResults';
import { useLibraryStore } from '@/store/library';
import { leaveView } from './leaveView';
import { taskRows } from './results';
import { ResultsActions } from './ResultsActions';
import { ResultsSummary } from './ResultsSummary';
import { ResultsTasks } from './ResultsTasks';
import { ViewHeader } from './ViewHeader';

const COLUMN = 'mx-auto flex w-full max-w-[760px] flex-col gap-6 px-4 py-5 @min-[520px]:px-6';

function ReadError({ id, error }: { id: string; error: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="text-callout text-danger">
        {t(error)}
      </p>
      <Button
        size="sm"
        onClick={() => {
          document.getElementById('ent-title')?.focus();
          void useEntResults.getState().read(id);
        }}
      >
        {t('notebooks.studio.retry')}
      </Button>
    </div>
  );
}

/** The read attempt. It comes back from the reader scrolled and focused as it was left. */
function Results({
  notebook,
  view,
  data,
}: {
  notebook: Notebook;
  view: ResultsState;
  data: NonNullable<ResultsState['data']>;
}) {
  const { id } = notebook;
  const scroller = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Read once: the spot is forgotten as soon as it has been used.
  const [spot] = useState(() => view.focus);
  const rows = taskRows(data);
  const mistakes = rows.some((row) => row.missed);

  useLayoutEffect(() => {
    const box = scroller.current;
    const kept = useEntResults.getState().views[id];
    if (!box || !kept) return;
    box.scrollTop = kept.scroll;
    const used =
      spot &&
      box.querySelector<HTMLElement>(
        `[data-review="${spot.task}"] [data-${spot.kind}="${spot.n}"]`,
      );
    (used || heading.current)?.focus({ preventScroll: true });
    // The window may have shrunk meanwhile.
    used?.scrollIntoView({ block: 'nearest' });
    // Used once: a later visit starts at the score.
    if (spot) useEntResults.getState().remember(id, { focus: null });
    // Read on the way out, while the box is still on the page.
    return () => useEntResults.getState().remember(id, { scroll: box.scrollTop });
  }, [id, spot]);

  return (
    // Relative, so that the labels hidden for screen readers scroll with it, not the window.
    <div ref={scroller} data-ent-results className="relative min-h-0 flex-1 overflow-y-auto">
      <div className={COLUMN}>
        {view.error && <ReadError id={id} error={view.error} />}
        <ResultsSummary id={id} data={data} heading={heading} />
        <ResultsTasks id={id} view={view} review={data.review} rows={rows} />
        {mistakes && <ResultsActions notebook={notebook} view={view} data={data} />}
      </div>
    </div>
  );
}

/** The results of one attempt, in place of the chat. */
export function ResultsView({ notebook, attempt }: { notebook: Notebook; attempt: number }) {
  const { t } = useTranslation();
  const { id } = notebook;
  const stored = useEntResults((s) => s.views[id]);
  const view = stored?.attempt === attempt ? stored : undefined;
  // The test that just ended, or an older one from the start screen.
  const ended = useEntStore((s) => s.exams[id]?.phase === 'finished');
  const subject = view?.data?.attempt.subject;

  useEffect(() => {
    const results = useEntResults.getState();
    results.open(id, attempt);
    void results.read(id);
    // Says which cited sources are still there.
    void useLibraryStore.getState().load();
  }, [id, attempt]);

  return (
    <>
      <ViewHeader
        id={id}
        title={subject ? t(`ent.subject.${subject}`) : t('ent.title')}
        back={{
          label: t(ended ? 'ent.end.back' : 'ent.results.back'),
          onClick: () => {
            if (!ended) return useEntResults.getState().close(id);
            useEntStore.getState().leaveEnd(id);
            leaveView();
          },
        }}
      />
      {view?.data ? (
        <Results key={attempt} notebook={notebook} view={view} data={view.data} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className={COLUMN}>
            {view?.error ? (
              <ReadError id={id} error={view.error} />
            ) : (
              <p role="status" className="text-body text-fg-muted">
                {t('ent.end.reading')}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
