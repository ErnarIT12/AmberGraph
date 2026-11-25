import { useTranslation } from 'react-i18next';
import { CircleCheck } from 'lucide-react';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { isDemo } from '@/lib/demo';
import { useAppStore } from '@/store/app';
import { ReviewCard } from './review/ReviewCard';

/** Nothing due: a centred, quiet "all caught up" state. */
function CaughtUp() {
  const { t } = useTranslation();
  return (
    <div className="flex h-full flex-col items-center justify-center px-(--gutter) pb-(--toolbar-h) pt-(--toolbar-h) text-center">
      <CircleCheck size={40} strokeWidth={1.5} aria-hidden="true" className="text-fg-muted" />
      <h1 className="mt-5 text-title2 text-fg">{t('review.empty.title')}</h1>
      <p className="mt-1 text-body text-fg-muted">{t('review.empty.next')}</p>
      <p className="mt-6 max-w-[56ch] text-callout text-fg-muted">{t('review.empty.loop')}</p>
    </div>
  );
}

export function Review() {
  const { t } = useTranslation();
  const dueCount = useAppStore((s) => s.dueCount);
  if (!isDemo()) return <CaughtUp />;
  return (
    <Page width="content">
      <PageHeader title={t('nav.review')} subtitle={t('today.cards', { count: dueCount })} />
      <ReviewCard />
    </Page>
  );
}
