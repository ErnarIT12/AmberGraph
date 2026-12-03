import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';

/** Previous and next screen, with the shortcuts between them where there is room. */
export function ExamFooter({
  previous,
  next,
  onGo,
}: {
  previous: string | null;
  next: string | null;
  onGo: (taskId: string | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-border-subtle px-4 py-3">
      <Button
        disabled={!previous}
        icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
        onClick={() => onGo(previous)}
      >
        {t('ent.exam.previous')}
      </Button>
      <p className="hidden flex-1 flex-wrap items-center justify-center gap-x-3 text-footnote text-fg-muted @min-[560px]:flex">
        <span className="flex items-center gap-1">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          {t('ent.exam.keys.move')}
        </span>
        <span className="flex items-center gap-1">
          <Kbd>1–6</Kbd>
          {t('ent.exam.keys.answer')}
        </span>
        <span className="flex items-center gap-1">
          <Kbd>F</Kbd>
          {t('ent.exam.keys.flag')}
        </span>
      </p>
      <Button variant="prominent" disabled={!next} onClick={() => onGo(next)}>
        {t('ent.exam.next')}
        <ChevronRight size={14} strokeWidth={1.8} aria-hidden="true" />
      </Button>
    </div>
  );
}
