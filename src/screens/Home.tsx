import { useId, useState, type FormEvent } from 'react';
import { CalendarCheck, ChevronRight, Info, Network, Sparkles, TrendingUp } from 'lucide-react';
import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Group, GroupHeader, GroupRow } from '@/components/ui/Group';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: ComponentType<LucideProps>;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="flex items-center gap-1.5 text-callout font-medium text-fg-muted">
        <Icon size={14} strokeWidth={1.6} aria-hidden="true" className="text-accent-icon" />
        {label}
      </p>
      <p className="text-title3 tabular-nums text-fg">{value}</p>
      <p className="text-footnote text-fg-muted">{hint}</p>
    </Card>
  );
}

interface Step {
  key: 'materials' | 'model' | 'session';
  to?: Route;
}

const STEPS: readonly Step[] = [
  { key: 'materials', to: 'library' },
  { key: 'model', to: 'settings' },
  { key: 'session' },
];

function GettingStarted() {
  const { t } = useTranslation();
  const navigate = useAppStore((s) => s.navigate);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="w-full">
      <GroupHeader id={headingId}>{t('home.start.title')}</GroupHeader>
      <Group>
        {STEPS.map((step, index) => {
          const to = step.to;
          return (
            <GroupRow key={step.key} inset="icon" onClick={to ? () => navigate(to) : undefined}>
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-callout font-semibold tabular-nums text-accent-fg"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body font-medium text-fg">
                  {t(`home.start.${step.key}.title`)}
                </span>
                <span className="block text-callout text-fg-muted">
                  {t(`home.start.${step.key}.hint`)}
                </span>
              </span>
              {to ? (
                <ChevronRight
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="shrink-0 text-fg-faint"
                />
              ) : (
                <Badge variant="neutral">{t('common.soon')}</Badge>
              )}
            </GroupRow>
          );
        })}
      </Group>
    </section>
  );
}

export function Home() {
  const { t } = useTranslation();
  const titleId = useId();
  const [topic, setTopic] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col items-center px-8 pb-12 pt-6">
      <Logo size={72} />
      <h1 id={titleId} className="mt-4 text-center text-largetitle text-fg">
        {t('home.title')}
      </h1>

      <form onSubmit={onSubmit} className="mt-6 w-full">
        <div className="focus-ring-within flex h-11 items-center gap-2.5 rounded-full border-[0.5px] border-border bg-elevated pl-4 pr-1.5 shadow-card">
          <Sparkles
            size={18}
            strokeWidth={1.6}
            aria-hidden="true"
            className="shrink-0 text-accent-icon"
          />
          <input
            aria-labelledby={titleId}
            placeholder={t('home.input.placeholder')}
            value={topic}
            onChange={(event) => {
              setTopic(event.target.value);
              setSubmitted(false);
            }}
            className="min-w-0 flex-1 bg-transparent text-title3 font-normal text-fg outline-none placeholder:text-fg-faint"
          />
          <Button type="submit" variant="prominent">
            {t('home.start.button')}
          </Button>
        </div>
        <p
          role="status"
          className={cn(
            'mt-2.5 flex items-center justify-center gap-1.5 px-1 text-callout transition-colors duration-150',
            submitted ? 'text-accent-text' : 'text-fg-muted',
          )}
        >
          <Info size={12} strokeWidth={1.6} aria-hidden="true" />
          {t('home.soon')}
        </p>
      </form>

      <div className="mt-8 grid w-full grid-cols-3 gap-3">
        <StatCard
          icon={CalendarCheck}
          label={t('home.stats.due')}
          value="0"
          hint={t('home.stats.dueHint')}
        />
        <StatCard
          icon={Network}
          label={t('home.stats.concepts')}
          value="0"
          hint={t('home.stats.conceptsHint')}
        />
        <StatCard
          icon={TrendingUp}
          label={t('home.stats.retention')}
          value="—"
          hint={t('home.stats.retentionHint')}
        />
      </div>

      <div className="mt-8 w-full">
        <GettingStarted />
      </div>
    </div>
  );
}
