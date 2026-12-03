import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { NO_EXAM, useEntStore } from '@/store/ent';

/** A session file that cannot be used: the only way on is to discard it, after asking. */
export function DamagedView({ id }: { id: string }) {
  const { t } = useTranslation();
  const { busy, error } = useEntStore((s) => s.exams[id] ?? NO_EXAM);
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <h3 className="flex items-center gap-2 text-title3 text-fg">
        <TriangleAlert size={18} strokeWidth={1.6} aria-hidden="true" className="text-danger" />
        {t('ent.damaged.title')}
      </h3>
      <p className="text-body text-fg-muted">{t('ent.damaged.body')}</p>
      {error && (
        <p role="alert" className="text-callout text-danger">
          {t(error)}
        </p>
      )}
      <Button variant="danger" disabled={busy} onClick={() => setAsking(true)}>
        {t('ent.damaged.discard')}
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent size="sm" showTitle title={t('ent.damaged.confirmTitle')}>
          <p className="px-6 pb-4 pt-2 text-body text-fg-muted">{t('ent.damaged.confirmBody')}</p>
          <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
            <DialogClose asChild>
              <Button>{t('common.cancel')}</Button>
            </DialogClose>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(false);
                void useEntStore.getState().discard(id);
              }}
            >
              {t('ent.damaged.discard')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
