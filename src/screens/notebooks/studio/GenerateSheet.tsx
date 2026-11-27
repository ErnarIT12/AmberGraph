import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import type { Notebook } from '@/lib/api/notebooks';
import type { StudioKind } from '@/lib/api/studio';
import { useStudioStore } from '@/store/studio';
import { noneSelected } from '../selection';
import { Field } from '../Field';
import { ModelNote } from '../ModelNote';

const COUNTS = [5, 10, 15, 20];
const DEFAULT_COUNT = 10;

/** Settings of one generator: an optional topic (required for theory notes) and a count. */
export function GenerateSheet({
  kind,
  notebook,
  initialTopic = '',
}: {
  kind: StudioKind;
  notebook: Notebook;
  initialTopic?: string;
}) {
  const { t } = useTranslation();
  const [topic, setTopic] = useState(initialTopic);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const counted = kind === 'quiz' || kind === 'flashcards';
  const noSources = notebook.sources.length === 0 || noneSelected(notebook);
  const ready = !noSources && (kind !== 'theory' || topic.trim() !== '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) void useStudioStore.getState().generate(kind, topic, counted ? count : null);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && useStudioStore.getState().setSheet(null)}>
      <DialogContent size="sm" showTitle title={t(`notebooks.studio.sheet.title.${kind}`)}>
        <form onSubmit={submit} autoComplete="off">
          <div className="flex flex-col gap-3 px-6 pb-4 pt-3">
            <Field
              label={t(
                kind === 'theory'
                  ? 'notebooks.studio.sheet.topic'
                  : 'notebooks.studio.sheet.topicOptional',
              )}
            >
              <TextField
                autoFocus
                value={topic}
                required={kind === 'theory'}
                placeholder={t(
                  kind === 'theory'
                    ? 'notebooks.studio.sheet.topicTheory'
                    : 'notebooks.studio.sheet.topicAll',
                )}
                onChange={(event) => setTopic(event.target.value)}
              />
            </Field>
            {counted && (
              <Field label={t(`notebooks.studio.sheet.count.${kind}`)}>
                <Select
                  className="w-28"
                  value={count}
                  onChange={(event) => setCount(Number(event.target.value))}
                >
                  {COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {noSources ? (
              <p className="text-callout text-fg-muted">
                {t(
                  noneSelected(notebook)
                    ? 'notebooks.studio.selectSources'
                    : 'notebooks.studio.sheet.noSources',
                )}
              </p>
            ) : (
              <ModelNote />
            )}
          </div>
          <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
            <DialogClose asChild>
              <Button>{t('common.cancel')}</Button>
            </DialogClose>
            <Button type="submit" variant="prominent" disabled={!ready}>
              {t('notebooks.studio.sheet.generate')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
