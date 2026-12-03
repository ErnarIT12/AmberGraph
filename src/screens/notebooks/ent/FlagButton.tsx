import { Flag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { useEntStore } from '@/store/ent';
import type { ExamTask } from './exam';

/** "Come back to this one". `compact` is the icon alone, for a question of a context block. */
export function FlagButton({
  id,
  task,
  compact = false,
}: {
  id: string;
  task: ExamTask;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const pending = useEntStore((s) => s.exams[id]?.flags[task.id]);
  const flagged = pending ?? task.view.flagged;
  const icon = (
    <Flag
      size={14}
      strokeWidth={1.8}
      aria-hidden="true"
      className={cn(flagged && 'fill-danger text-danger')}
    />
  );
  const toggle = () => void useEntStore.getState().flag(id, task.id, !flagged);
  return compact ? (
    <IconButton
      label={t('ent.exam.flagTask', { number: task.number })}
      icon={icon}
      aria-pressed={flagged}
      className="aria-pressed:bg-active"
      onClick={toggle}
    />
  ) : (
    <Button
      size="sm"
      icon={icon}
      aria-pressed={flagged}
      className="aria-pressed:bg-active"
      onClick={toggle}
    >
      {t('ent.exam.flag')}
    </Button>
  );
}
