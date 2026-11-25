import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Footnote-size header above a group, sentence case. */
export function GroupHeader({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="section-label mb-1.5 px-4">
      {children}
    </h2>
  );
}

/** Footnote text below a group. */
export function GroupFooter({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 px-4 text-footnote text-fg-muted">{children}</p>;
}

/** macOS grouped inset list: rounded surface, rows divided by inset hairlines. */
export function Group({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <ul
      className={cn(
        'overflow-hidden rounded-card border-[0.5px] border-border-subtle bg-elevated shadow-card',
        className,
      )}
    >
      {children}
    </ul>
  );
}

const INSET = {
  none: 'not-first:before:left-0',
  text: 'not-first:before:left-4',
  icon: 'not-first:before:left-14',
} as const;
const ROW = 'flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left';

interface GroupRowProps {
  /** Where the separator starts: full width, aligned with the text, or after a leading icon. */
  inset?: keyof typeof INSET;
  /** Makes the whole row a button. */
  onClick?: () => void;
  children: ReactNode;
}

/** One row of a Group, at least 44px tall. The separator above it is a hairline. */
export function GroupRow({ inset = 'text', onClick, children }: GroupRowProps) {
  return (
    <li
      className={cn(
        'relative not-first:before:absolute not-first:before:right-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-border-subtle',
        INSET[inset],
      )}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            ROW,
            'focus-ring focus-visible:-outline-offset-3! transition-colors duration-150 ease-out hover:bg-hover active:bg-active',
          )}
        >
          {children}
        </button>
      ) : (
        <div className={ROW}>{children}</div>
      )}
    </li>
  );
}
