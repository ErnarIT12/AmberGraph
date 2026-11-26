import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** The heading of a step. It takes focus when the step appears, so screen readers start there. */
export function StepHeading({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <h2 ref={ref} tabIndex={-1} className={cn('text-title2 text-fg outline-none', className)}>
      {children}
    </h2>
  );
}
