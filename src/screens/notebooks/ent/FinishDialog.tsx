import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import type { EntSessionView } from '@/lib/api/ent';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { listTasks, tally } from './exam';

interface FinishDialogProps {
  id: string;
  session: EntSessionView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Asks before submitting and says what is still open. Unsaved answers are never dropped unsaid. */
export function FinishDialog({ open, onOpenChange, ...props }: FinishDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" showTitle title={t('ent.finish.title')}>
        <Body {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Body({
  id,
  session,
  onClose,
}: {
  id: string;
  session: EntSessionView;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { drafts, flags, busy } = useEntStore((s) => s.exams[id] ?? NO_EXAM);
  const left = tally(listTasks(session.items), drafts, flags);
  // Amber tried once more and the answers still would not save.
  const [stuck, setStuck] = useState(false);
  const force = stuck && left.unsaved > 0;

  const finish = async () => {
    if (await useEntStore.getState().finish(id, force)) onClose();
    else setStuck(true);
  };

  return (
    <>
      <div className="flex flex-col gap-1 px-6 pb-4 pt-2 text-body text-fg">
        <p>{t('ent.finish.unanswered', { count: left.unanswered })}</p>
        <p>{t('ent.finish.flagged', { count: left.flagged })}</p>
        {left.unchecked > 0 && <p>{t('ent.finish.unchecked', { count: left.unchecked })}</p>}
        {left.unsaved > 0 && (
          <p role="alert" className="text-danger">
            {force
              ? t('ent.finish.stuck', { count: left.unsaved })
              : t('ent.finish.unsaved', { count: left.unsaved })}
          </p>
        )}
        <p className="text-fg-muted">{t('ent.finish.note')}</p>
      </div>
      <div className="flex min-h-14 flex-wrap items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
        <DialogClose asChild>
          <Button autoFocus>{t('ent.finish.back')}</Button>
        </DialogClose>
        <Button
          variant={force ? 'danger' : 'prominent'}
          disabled={busy}
          onClick={() => void finish()}
        >
          {t(force ? 'ent.finish.force' : 'ent.finish.confirm')}
        </Button>
      </div>
    </>
  );
}
