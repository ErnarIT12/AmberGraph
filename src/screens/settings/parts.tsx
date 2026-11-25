import type { ReactNode } from 'react';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { GroupRow, RowText } from '@/components/ui/Group';

/** A settings detail page: large title, then groups spaced 32px apart. */
export function SettingsPane({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page width="form">
      <PageHeader title={title} />
      <div className="flex flex-col gap-8">{children}</div>
    </Page>
  );
}

/** One form row: label (and supporting line) on the left, control or value on the right. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <GroupRow>
      <RowText label={label} hint={hint} />
      {children && <div className="flex shrink-0 items-center gap-3">{children}</div>}
    </GroupRow>
  );
}

/** Secondary text value on the right of a row. */
export function RowValue({ children }: { children: ReactNode }) {
  return <span className="text-body tabular-nums text-fg-muted">{children}</span>;
}
