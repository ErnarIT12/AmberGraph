import { Pause } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { NO_EXAM, useEntStore } from '@/store/ent';

/** Stands where the strip and the task were: while paused neither is on screen. */
export function PausedView({ id }: { id: string }) {
  const { t } = useTranslation();
  const busy = useEntStore((s) => (s.exams[id] ?? NO_EXAM).busy);
  const resume = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    resume.current?.focus();
  }, []);
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3 px-6 py-8 text-center">
      <Pause size={32} strokeWidth={1.4} aria-hidden="true" className="text-fg-muted" />
      <h3 className="text-title2 text-fg">{t('ent.paused.title')}</h3>
      <p className="max-w-[48ch] text-body text-fg-muted">{t('ent.paused.body')}</p>
      <Button
        ref={resume}
        variant="prominent"
        aria-disabled={busy}
        onClick={() => void useEntStore.getState().resume(id)}
      >
        {t('ent.paused.resume')}
      </Button>
    </div>
  );
}
