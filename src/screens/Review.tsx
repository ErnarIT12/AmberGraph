import { Brain, CheckCircle2, Gem, Link2, MessageSquareText } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { LucideProps } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';

const STEPS: ReadonlyArray<{
  key: 'recall' | 'explain' | 'connect' | 'retain';
  icon: ComponentType<LucideProps>;
}> = [
  { key: 'recall', icon: Brain },
  { key: 'explain', icon: MessageSquareText },
  { key: 'connect', icon: Link2 },
  { key: 'retain', icon: Gem },
];

export function Review() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[880px] flex-col items-center justify-center gap-12 px-6 py-10">
      <EmptyState
        icon={<CheckCircle2 size={20} strokeWidth={1.75} aria-hidden="true" />}
        title={t('review.empty.title')}
        description={t('review.empty.body')}
      />
      <section aria-labelledby="review-loop" className="@container w-full">
        <h2 id="review-loop" className="section-label mb-2 px-1">
          {t('review.loop.title')}
        </h2>
        <ol className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
          {STEPS.map(({ key, icon: Icon }, index) => (
            <li key={key}>
              <Card className="h-full p-4">
                <div className="flex items-center justify-between">
                  <span className="flex size-7 items-center justify-center rounded-control bg-accent-soft text-accent-text">
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-callout font-medium tabular-nums text-fg-faint"
                  >
                    {index + 1}
                  </span>
                </div>
                <h3 className="mt-3 text-body font-semibold text-fg">
                  {t(`review.loop.${key}.title`)}
                </h3>
                <p className="mt-1 text-callout text-fg-muted">{t(`review.loop.${key}.body`)}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
