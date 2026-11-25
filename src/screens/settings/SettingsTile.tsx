import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { cn } from '@/lib/cn';

export type TileTone = 'neutral' | 'ink' | 'accent' | 'success';

const TONES: Record<TileTone, string> = {
  neutral: 'bg-tile-neutral text-tile-fg',
  ink: 'bg-tile-ink text-tile-fg',
  accent: 'bg-accent text-accent-fg',
  success: 'bg-success text-accent-fg',
};

/** Small rounded colour tile behind a category icon, like System Settings. */
export function SettingsTile({
  icon: Icon,
  tone,
  size = 24,
}: {
  icon: ComponentType<LucideProps>;
  tone: TileTone;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center rounded-thumb', TONES[tone])}
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.62)} strokeWidth={1.8} />
    </span>
  );
}
