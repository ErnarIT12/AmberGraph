import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Group } from '@/components/ui/Group';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import {
  entErrorKey,
  entPreviewTest,
  entSubjectInfo,
  type EntLang,
  type EntSubject,
} from '@/lib/api/ent';
import type { Notebook } from '@/lib/api/notebooks';
import { isTauri } from '@/lib/tauri';
import { useEntStore } from '@/store/ent';
import { useEntJobs } from '@/store/entJobs';
import { useNotebooksStore } from '@/store/notebooks';
import { DrillOptions } from './DrillOptions';
import { PracticeOptions } from './PracticeOptions';
import { SettingRow, Switch } from './SettingRow';
import {
  canAsk,
  defaultSettings,
  hasSecondList,
  mediumOf,
  SUBJECTS,
  testRequest,
  type Settings,
} from './setup';
import { PastTests } from './PastTests';
import { StartActions } from './StartActions';
import { useLoaded } from './useLoaded';

/** What the test is made of: subject, kind of test and its options, then compose or start. */
export function StartView({ notebook }: { notebook: Notebook }) {
  const { t, i18n } = useTranslation();
  const { id, ent_subject: subject } = notebook;
  const stored = useEntStore((s) => s.settings[id]);
  const settings = stored ?? defaultSettings(i18n.language);
  const change = (patch: Partial<Settings>) =>
    useEntStore.getState().setSettings(id, { ...settings, ...patch });
  const [saveError, setSaveError] = useState<string | null>(null);

  const medium = subject ? mediumOf(settings, subject) : 'native';
  const info = useLoaded(subject ? `${subject} ${settings.lang} ${medium}` : null, () =>
    entSubjectInfo(subject as EntSubject, settings.lang, medium),
  );
  const available = info.fresh ? (info.data?.types.map((type) => type.kind) ?? []) : [];
  const askable = available.length > 0 && canAsk(settings, available);
  const request = subject && askable ? testRequest(settings, subject, available) : null;
  // A finished batch adds ready tasks, and a source taken out takes its tasks along.
  const job = useEntJobs((s) => s.jobs[id]);
  const composing = job?.status === 'running';
  const sources = [notebook.sources, notebook.excluded_sources];
  const preview = useLoaded(
    request ? JSON.stringify([id, subject, request, sources, job?.accepted, job?.status]) : null,
    () => entPreviewTest(id, request as NonNullable<typeof request>),
  );
  const failed = info.error ?? preview.error;

  const saveSubject = async (value: EntSubject) => {
    // The topics and types of one subject mean nothing in another.
    change({ types: null, topics: null });
    setSaveError(await useNotebooksStore.getState().update(id, { ent_subject: value }));
  };

  return (
    <>
      {!isTauri() && <p className="text-callout text-fg-muted">{t('notebooks.unavailable')}</p>}
      <Group className="shrink-0">
        <SettingRow
          label={t('ent.start.subject')}
          hint={t(composing ? 'ent.start.subjectLocked' : 'ent.start.subjectHint')}
        >
          {(ids) => (
            <Select
              {...ids}
              className="max-w-[60%]"
              value={subject ?? ''}
              disabled={composing}
              onChange={(event) => void saveSubject(event.target.value as EntSubject)}
            >
              {!subject && (
                <option value="" disabled>
                  {t('ent.start.choose')}
                </option>
              )}
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {t(`ent.subject.${value}`)}
                </option>
              ))}
            </Select>
          )}
        </SettingRow>
        <SettingRow label={t('ent.start.lang')}>
          {(ids) => (
            <Select
              {...ids}
              value={settings.lang}
              onChange={(event) => change({ lang: event.target.value as EntLang })}
            >
              <option value="ru">{t('ent.start.langRu')}</option>
              <option value="kk">{t('ent.start.langKk')}</option>
            </Select>
          )}
        </SettingRow>
        {subject && hasSecondList(subject) && (
          <SettingRow label={t('ent.start.second')} hint={t('ent.start.secondHint')}>
            {(ids) => (
              <Switch
                {...ids}
                checked={settings.second}
                onChange={(second) => change({ second, topics: null })}
              />
            )}
          </SettingRow>
        )}
      </Group>
      {saveError && (
        <p role="alert" className="text-callout text-danger">
          {t(saveError)}
        </p>
      )}
      {!subject ? (
        <p className="text-callout text-fg-muted">{t('ent.start.needSubject')}</p>
      ) : (
        <>
          <SegmentedControl
            label={t('ent.start.mode')}
            className="self-start"
            value={settings.mode}
            onChange={(mode) => change({ mode })}
            options={[
              { value: 'drill', label: t('ent.start.drill') },
              { value: 'practice', label: t('ent.start.practice') },
            ]}
          />
          {settings.mode === 'drill' ? (
            <DrillOptions
              settings={settings}
              change={change}
              preview={preview.data}
              total={info.data?.tasks}
            />
          ) : (
            info.data && (
              <PracticeOptions
                settings={settings}
                change={change}
                info={info.data}
                preview={request ? preview.data : null}
              />
            )
          )}
          {failed !== undefined && (
            <div className="flex flex-col items-start gap-2">
              <p role="alert" className="text-callout text-danger">
                {t(entErrorKey(failed))}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  document.getElementById('ent-title')?.focus();
                  info.reload();
                  preview.reload();
                }}
              >
                {t('notebooks.studio.retry')}
              </Button>
            </div>
          )}
          <StartActions
            notebook={notebook}
            settings={settings}
            available={available}
            request={request}
            preview={request && preview.fresh ? preview.data : null}
          />
        </>
      )}
      <PastTests key={id} id={id} />
    </>
  );
}
