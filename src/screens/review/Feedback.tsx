import { CircleCheck, CircleDashed, CircleX, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InlineMarkdown } from '../notebooks/Markdown';
import { Badge } from '@/components/ui/Badge';
import type { Check, Verdict } from '@/lib/api/session';
import { cn } from '@/lib/cn';

const VERDICT: Record<Verdict, { icon: LucideIcon; tone: string }> = {
  correct: { icon: CircleCheck, tone: 'text-success' },
  partial: { icon: CircleDashed, tone: 'text-accent-text' },
  incorrect: { icon: CircleX, tone: 'text-danger' },
};

function Chips({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-footnote text-fg-muted">{label}</span>
      {items.map((item) => (
        <Badge key={item} className="h-auto min-h-5 whitespace-normal py-0.5">
          <span>
            <InlineMarkdown text={item} />
          </span>
        </Badge>
      ))}
    </div>
  );
}

/** The model's verdict (icon and word), its sentences, what was covered and what is missing. */
export function Feedback({ check }: { check: Check }) {
  const { t } = useTranslation();
  const { icon: Icon, tone } = VERDICT[check.verdict];
  return (
    <div className="flex flex-col gap-3">
      <p className={cn('flex items-center gap-2 text-headline', tone)}>
        <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
        {t(`review.verdict.${check.verdict}`)}
      </p>
      <p className="text-body text-fg">
        <InlineMarkdown text={check.feedback} />
      </p>
      <Chips label={t('review.feedback.covered')} items={check.covered} />
      <Chips label={t('review.feedback.missing')} items={check.missing} />
      {check.misconception && (
        <p className="text-callout text-fg-muted">
          <InlineMarkdown
            text={t('review.feedback.misconception', { text: check.misconception })}
          />
        </p>
      )}
    </div>
  );
}
