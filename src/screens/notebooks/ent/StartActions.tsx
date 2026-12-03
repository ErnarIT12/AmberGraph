import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { EntItemType, EntPreview, EntTestRequest } from '@/lib/api/ent';
import type { Notebook } from '@/lib/api/notebooks';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { useEntJobs } from '@/store/entJobs';
import { noneSelected } from '../selection';
import { ComposeJob } from './ComposeJob';
import { ComposeOffer } from './ComposeOffer';
import { focusNext } from './focusNext';
import { MissingTopics } from './MissingTopics';
import { canAsk, composeRequest, isShort, mediumOf, type Settings } from './setup';

/** What the bank lacks, composing it, and starting with what there is. */
export function StartActions({
  notebook,
  settings,
  available,
  request,
  preview,
}: {
  notebook: Notebook;
  settings: Settings;
  available: EntItemType[];
  request: EntTestRequest | null;
  /** The preview of `request`, once it is here. */
  preview: EntPreview | null;
}) {
  const { t } = useTranslation();
  const { id, ent_subject: subject } = notebook;
  const { busy, error } = useEntStore((s) => s.exams[id] ?? NO_EXAM);
  const job = useEntJobs((s) => s.jobs[id]);
  const [offered, setOffered] = useState(false);
  const running = job?.status === 'running';
  const short = preview !== null && isShort(preview);
  const blocked =
    notebook.sources.length === 0
      ? 'ent.start.noSources'
      : noneSelected(notebook)
        ? 'notebooks.studio.selectSources'
        : null;
  const ready = preview !== null && preview.tasks > 0;
  const offering = offered && short && !running && !blocked;
  // The button pressed for the offer goes, so focus moves into it.
  const offer = () => {
    setOffered(true);
    focusNext('[data-ent-offer]', '#ent-title');
  };

  return (
    <>
      <MissingTopics
        preview={preview}
        job={job}
        asked={
          subject && {
            subject,
            lang: settings.lang,
            medium: mediumOf(settings, subject),
            mode: settings.mode,
          }
        }
      />
      {preview && preview.unverified > 0 && (
        <p className="text-callout text-fg-muted">
          {t('ent.start.unverified', { count: preview.unverified })}
        </p>
      )}
      {available.length > 0 && !canAsk(settings, available) && (
        <p className="text-callout text-fg-muted">{t('ent.start.nothingChosen')}</p>
      )}
      {job && <ComposeJob id={id} job={job} onAgain={offer} />}
      {offering && subject && (
        <ComposeOffer
          id={id}
          subject={subject}
          mode={settings.mode}
          request={composeRequest(settings, preview, available)}
          lang={settings.lang}
          medium={mediumOf(settings, subject)}
          verify={settings.verify}
          onDone={() => setOffered(false)}
        />
      )}
      {short && blocked && <p className="text-callout text-fg-muted">{t(blocked)}</p>}
      {error && (
        <p role="alert" className="text-callout text-danger">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {error === 'ent.error.session_open' && (
          <Button variant="prominent" onClick={() => void useEntStore.getState().load(id)}>
            {t('ent.tile.continue')}
          </Button>
        )}
        {short && !running && !offering && (
          <Button
            data-ent-action="compose"
            variant="prominent"
            disabled={blocked !== null}
            onClick={offer}
          >
            {t('ent.start.compose')}
          </Button>
        )}
        {(ready || !short) && (
          <Button
            data-ent-action="start"
            variant={short ? 'bordered' : 'prominent'}
            disabled={!ready || busy}
            onClick={() => request && void useEntStore.getState().start(id, request)}
          >
            {short && preview
              ? t('ent.start.startShort', { count: preview.tasks })
              : t('ent.start.start')}
          </Button>
        )}
      </div>
    </>
  );
}
