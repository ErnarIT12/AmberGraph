import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** The heading of a step. It takes focus when the step appears, so screen readers start there. */
export function StepHeading({
  children,
  className,
  focus = true,
}: {
  children: ReactNode;
  className?: string;
  /** False when the step puts focus on a control instead. */
  focus?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus({ preventScroll: true });
  }, [focus]);
  return (
    <h2 ref={ref} tabIndex={-1} className={cn('text-title2 text-fg outline-none', className)}>
      {children}
    </h2>
  );
}
