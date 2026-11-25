import { cn } from '@/lib/cn';
import { LogoMark } from './LogoMark';

interface WordmarkProps {
  /** Height of the mark in px; the text scales with it. */
  size?: number;
  className?: string;
}

/** LogoMark followed by "Amber" (Inter 600, tracking -0.02em). */
export function Wordmark({ size = 24, className }: WordmarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark size={size} decorative />
      <span
        className="font-semibold text-fg"
        style={{ fontSize: Math.round(size * 0.67), letterSpacing: '-0.02em', lineHeight: 1 }}
      >
        Amber
      </span>
    </span>
  );
}
