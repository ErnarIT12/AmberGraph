import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Select } from '@/components/ui/Select';
import type { Notebook } from '@/lib/api/notebooks';
import { RANGES, type GraphSettings } from './graphSettings';

type Slider = keyof typeof RANGES;
const SLIDERS: readonly Slider[] = ['repulsion', 'linkStrength', 'linkDistance'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-headline text-fg">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-default items-start gap-2.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="focus-ring mt-0.5 size-4 shrink-0 accent-accent"
      />
      <span className="flex flex-col">
        <span className="text-body text-fg">{label}</span>
        {hint && <span className="text-footnote text-fg-muted">{hint}</span>}
      </span>
    </label>
  );
}

interface GraphSettingsPanelProps {
  settings: GraphSettings;
  notebooks: readonly Notebook[];
  onChange: (patch: Partial<GraphSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

/** Compact glass panel at the right edge: filter by notebook, display toggles, live force sliders. */
export function GraphSettingsPanel({
  settings,
  notebooks,
  onChange,
  onReset,
  onClose,
}: GraphSettingsPanelProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  const notebookId = notebooks.some((n) => n.id === settings.notebookId) ? settings.notebookId : '';

  return (
    <aside
      ref={root}
      tabIndex={-1}
      aria-label={t('graph.settings.label')}
      className="glass absolute right-4 top-4 flex max-h-[calc(100%-2rem)] w-70 min-[1100px]:w-80 flex-col gap-5 overflow-y-auto rounded-panel p-4 outline-none"
    >
      <header className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 text-title3 text-fg">{t('graph.settings.label')}</h2>
        <IconButton
          label={t('graph.settings.close')}
          icon={<X size={16} strokeWidth={1.6} aria-hidden="true" />}
          onClick={onClose}
          className="-mr-1"
        />
      </header>
      <Section title={t('graph.settings.filter')}>
        <label className="flex flex-col gap-1.5">
          <span className="text-callout text-fg-muted">{t('graph.settings.notebook')}</span>
          <Select
            value={notebookId ?? ''}
            onChange={(event) => onChange({ notebookId: event.target.value || null })}
          >
            <option value="">{t('graph.settings.allNotebooks')}</option>
            {notebooks.map((notebook) => (
              <option key={notebook.id} value={notebook.id}>
                {notebook.title}
              </option>
            ))}
          </Select>
        </label>
      </Section>
      <Section title={t('graph.settings.display')}>
        <Toggle
          label={t('graph.settings.labels')}
          checked={settings.labels}
          onChange={(labels) => onChange({ labels })}
        />
        <Toggle
          label={t('graph.settings.memoryColour')}
          hint={t('graph.settings.memoryColourHint')}
          checked={settings.memoryColour}
          onChange={(memoryColour) => onChange({ memoryColour })}
        />
      </Section>
      <Section title={t('graph.settings.forces')}>
        {SLIDERS.map((key) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between text-callout text-fg-muted">
              {t(`graph.settings.${key}`)}
              <span className="tabular-nums">{settings[key]}</span>
            </span>
            <input
              type="range"
              {...RANGES[key]}
              value={settings[key]}
              onChange={(event) => onChange({ [key]: Number(event.target.value) })}
              className="focus-ring w-full accent-accent"
            />
          </label>
        ))}
      </Section>
      <Button variant="plain" size="sm" className="self-start" onClick={onReset}>
        {t('graph.settings.reset')}
      </Button>
    </aside>
  );
}
