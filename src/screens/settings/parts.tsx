import type { ReactNode } from 'react';
import { Group, GroupFooter, GroupHeader, GroupRow } from '@/components/ui/Group';

/** A titled form section: header, grouped rows, optional footnote. */
export function SettingsSection({
  id,
  title,
  footer,
  children,
}: {
  id: string;
  title: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `settings-${id}-title`;
  return (
    <section id={`settings-${id}`} aria-labelledby={headingId}>
      <GroupHeader id={headingId}>{title}</GroupHeader>
      <Group>{children}</Group>
      {footer && <GroupFooter>{footer}</GroupFooter>}
    </section>
  );
}

/** One form row: label (and hint) on the left, control or value on the right. */
export function SettingRow({
  label,
  hint,
  icon,
  children,
}: {
  label: string;
  hint?: string;
  /** Leading icon tile; moves the separator inset to match. */
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <GroupRow inset={icon ? 'icon' : 'text'}>
      {icon}
      <div className="min-w-0 flex-1">
        <p className="text-body text-fg">{label}</p>
        {hint && <p className="text-callout text-fg-muted">{hint}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-3">{children}</div>}
    </GroupRow>
  );
}

/** Rounded tile behind a row icon, like the tiles in System Settings. */
export function IconTile({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-text">
      {children}
    </span>
  );
}

/** Secondary text value on the right of a row. */
export function RowValue({ children }: { children: ReactNode }) {
  return <span className="text-body tabular-nums text-fg-muted">{children}</span>;
}
