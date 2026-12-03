import { Clock, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntSessionView } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { useEntStore } from '@/store/ent';
import { formatClock, timeLeft, warningCrossed } from './exam';

/** How often the core is asked again if the time looks out and the test is still open. */
const ASK_AGAIN_MS = 1000;

interface CountdownProps {
  id: string;
  session: EntSessionView;
}

/**
 * The time left, to the deadline Rust set. It is not read out as it runs: only the 15 and 5
 * minute marks are announced. When it reaches zero the core is asked, which submits the test.
 */
export function Countdown(props: CountdownProps) {
  // A pause moves the deadline: a new clock, so that no reading from before it is shown.
  return <Clockface key={props.session.deadline ?? 'paused'} {...props} />;
}

function Clockface({ id, session }: CountdownProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const [warning, setWarning] = useState<5 | 15 | null>(null);
  const { deadline } = session;

  useEffect(() => {
    if (deadline === null) return;
    let before = deadline - Date.now();
    let asked = 0;
    const tick = () => {
      const time = Date.now();
      const left = deadline - time;
      setNow(time);
      const crossed = warningCrossed(before, left);
      if (crossed) setWarning(crossed);
      // Screen time up to here is reported while the test is surely still open.
      if (before > 2000 && left <= 2000) useEntStore.getState().reportTime();
      before = left;
      if (left <= 0 && time - asked >= ASK_AGAIN_MS) {
        asked = time;
        void useEntStore.getState().expire(id);
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [id, deadline]);

  const left = timeLeft(session, now) ?? 0;
  const low = left <= 5 * 60_000;
  const Icon = low ? TriangleAlert : Clock;
  return (
    <>
      <div
        role="timer"
        aria-label={t('ent.exam.timeLeft')}
        className={cn(
          'flex items-center gap-1.5 px-1 text-title3 tabular-nums',
          low ? 'text-danger' : 'text-fg',
        )}
      >
        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
        {formatClock(left)}
      </div>
      <span aria-live="polite" className="sr-only">
        {warning ? t('ent.exam.warning', { count: warning }) : ''}
      </span>
    </>
  );
}
