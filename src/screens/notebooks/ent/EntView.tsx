import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Notebook } from '@/lib/api/notebooks';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { DamagedView } from './DamagedView';
import { EndView } from './EndView';
import { ExamView } from './ExamView';
import { StartView } from './StartView';
import { ViewHeader } from './ViewHeader';

/** The ENT test of a notebook, in place of the chat. */
export function EntView({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const { phase, session, error } = useEntStore((s) => s.exams[notebook.id] ?? NO_EXAM);

  // The exam focuses its task, the end screen its result; the others start at their heading.
  useEffect(() => {
    if (phase === 'setup' || phase === 'damaged') document.getElementById('ent-title')?.focus();
  }, [phase]);

  return (
    // Focusable, so that a click on its text leaves the focus in the test and the keys working.
    <section
      aria-labelledby="ent-title"
      tabIndex={-1}
      className="@container flex h-full min-w-0 flex-col outline-none"
    >
      {phase === 'open' && session ? (
        <ExamView key={session.id} id={notebook.id} session={session} />
      ) : (
        <>
          <ViewHeader
            id={notebook.id}
            title={t(phase === 'setup' ? 'ent.start.title' : 'ent.title')}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-[68ch] flex-col gap-5 px-4 py-5 @min-[520px]:px-6">
              {phase === 'loading' && (
                <p role="status" className="text-body text-fg-muted">
                  {t('ent.loading')}
                </p>
              )}
              {phase === 'failed' && (
                <div className="flex flex-col items-start gap-3">
                  <p role="alert" className="text-body text-danger">
                    {t('ent.failed', { reason: t(error ?? 'notebooks.error.unknown') })}
                  </p>
                  <Button
                    onClick={() => {
                      document.getElementById('ent-title')?.focus();
                      void useEntStore.getState().load(notebook.id);
                    }}
                  >
                    {t('notebooks.studio.retry')}
                  </Button>
                </div>
              )}
              {phase === 'setup' && <StartView notebook={notebook} />}
              {phase === 'damaged' && <DamagedView id={notebook.id} />}
              {phase === 'finished' && <EndView id={notebook.id} />}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
