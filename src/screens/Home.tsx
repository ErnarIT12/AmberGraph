import { useId, useState, type FormEvent } from 'react';
import { ArrowRight, ChevronRight, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';

/** Faint amber halo and thin astrolabe rings echoing the logo. Decorative, Home only. */
function HomeBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute left-1/2 top-[104px] size-[760px] -translate-x-1/2 -translate-y-1/2"
        style={{
          background:
            'radial-gradient(closest-side, color-mix(in srgb, var(--accent) 7%, transparent), transparent)',
        }}
      />
      <svg
        viewBox="-480 -480 960 960"
        fill="none"
        className="absolute left-1/2 top-[104px] size-[960px] -translate-x-1/2 -translate-y-1/2 stroke-accent"
      >
        <g className="home-rings">
          <circle r="150" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="36 22 6 22" />
          <circle r="230" strokeOpacity="0.07" strokeWidth="1" />
          <circle r="330" strokeOpacity="0.06" strokeWidth="1" strokeDasharray="14 28" />
          <circle r="450" strokeOpacity="0.04" strokeWidth="1" />
          <circle cy="-150" r="3" strokeWidth="0" className="fill-glow" fillOpacity="0.35" />
          <circle
            cx="230"
            cy="0"
            r="2.4"
            strokeWidth="0"
            className="fill-fg-muted"
            fillOpacity="0.3"
          />
          <circle
            cx="-330"
            cy="0"
            r="2.4"
            strokeWidth="0"
            className="fill-glow"
            fillOpacity="0.25"
          />
        </g>
      </svg>
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-4">
      <p className="meta-label">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-fg">{value}</p>
      <p className="mt-1 text-xs text-fg-muted">{hint}</p>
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
      <h2 id={headingId} className="meta-label mb-2 px-1">
        {t('home.start.title')}
      </h2>
      <Card className="overflow-hidden">
        <ol className="divide-y divide-border-subtle">
          {STEPS.map((step, index) => {
            const body = (
              <>
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-app text-xs font-medium tabular-nums text-fg-muted"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block text-sm font-medium text-fg">
                    {t(`home.start.${step.key}.title`)}
                  </span>
                  <span className="block text-xs text-fg-muted">
                    {t(`home.start.${step.key}.hint`)}
                  </span>
                </span>
              </>
            );
            const to = step.to;
            return (
              <li key={step.key}>
                {to ? (
                  <button
                    type="button"
                    onClick={() => navigate(to)}
                    className="focus-ring group flex w-full items-center gap-3 px-4 py-3 transition-colors duration-150 ease-out hover:bg-hover"
                  >
                    {body}
                    <ChevronRight
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="text-fg-faint transition-colors group-hover:text-fg-muted"
                    />
                  </button>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3">
                    {body}
                    <Badge variant="outline">{t('common.soon')}</Badge>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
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
    <div className="relative min-h-full">
      <HomeBackdrop />
      <div className="relative mx-auto flex w-full max-w-[680px] flex-col items-center px-6 pb-10 pt-12">
        <Logo size={112} />
        <h1 id={titleId} className="mt-5 text-center text-2xl font-semibold tracking-tight text-fg">
          {t('home.title')}
        </h1>

        <form onSubmit={onSubmit} className="mt-6 w-full">
          <div className="relative">
            <Input
              size="lg"
              aria-labelledby={titleId}
              placeholder={t('home.input.placeholder')}
              value={topic}
              onChange={(event) => {
                setTopic(event.target.value);
                setSubmitted(false);
              }}
              className="pr-28"
            />
            <div className="absolute inset-y-0 right-1.5 flex items-center">
              <Button
                type="submit"
                variant="primary"
                icon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                className="flex-row-reverse"
              >
                {t('home.start.button')}
              </Button>
            </div>
          </div>
          <p
            role="status"
            className={cn(
              'mt-2 flex items-center gap-1.5 px-1 text-xs transition-colors duration-150',
              submitted ? 'text-accent-text' : 'text-fg-faint',
            )}
          >
            <Info size={12} strokeWidth={1.75} aria-hidden="true" />
            {t('home.soon')}
          </p>
        </form>

        <div className="mt-8 grid w-full grid-cols-3 gap-3">
          <StatCard label={t('home.stats.due')} value="0" hint={t('home.stats.dueHint')} />
          <StatCard
            label={t('home.stats.concepts')}
            value="0"
            hint={t('home.stats.conceptsHint')}
          />
          <StatCard
            label={t('home.stats.retention')}
            value="—"
            hint={t('home.stats.retentionHint')}
          />
        </div>

        <div className="mt-8 w-full">
          <GettingStarted />
        </div>
      </div>
    </div>
  );
}
