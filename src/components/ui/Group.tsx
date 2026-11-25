import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Header above a group. Shares the group's left edge. */
export function GroupHeader({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mb-2 text-headline text-fg">
      {children}
    </h2>
  );
}

/** Footnote text below a group. */
export function GroupFooter({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-footnote text-fg-muted">{children}</p>;
}

/** macOS grouped list: rounded surface, rows divided by inset hairlines. */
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

const ROW = 'flex min-h-(--row-h) w-full items-center gap-3 px-4 py-2.5 text-left';

interface GroupRowProps {
  /** Makes the whole row a button. */
  onClick?: () => void;
  children: ReactNode;
}

/** One row of a Group, at least 44px tall. The separator above it is a hairline inset 16px. */
export function GroupRow({ onClick, children }: GroupRowProps) {
  return (
    <li className="relative not-first:before:absolute not-first:before:left-4 not-first:before:right-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-border-subtle">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            ROW,
            'focus-ring focus-visible:-outline-offset-3! transition-colors duration-120 ease-out hover:bg-hover active:bg-active',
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

/** Label (and optional supporting line) of a row. */
export function RowText({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-body text-fg">{label}</p>
      {hint && <p className="text-callout text-fg-muted">{hint}</p>}
    </div>
  );
}
