import { cn } from '@/lib/cn';
import type { MemoryLevel } from '@/lib/memory';

const FILL: Record<MemoryLevel, string> = {
  strong: 'bg-mem-strong shadow-[0_0_6px_var(--mem-strong)]',
  good: 'bg-mem-good',
  fading: 'bg-mem-fading',
  weak: 'bg-mem-weak',
  new: 'border border-border-strong bg-mem-new',
};

/** A dot on the memory scale. Pair it with a label or percentage: never colour alone. */
export function MemoryDot({ level, size = 10 }: { level: MemoryLevel; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block shrink-0 rounded-full', FILL[level])}
      style={{ width: size, height: size }}
    />
  );
}
