import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';

export function SettingsSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const headingId = `settings-${id}-title`;
  return (
    <section id={`settings-${id}`} aria-labelledby={headingId} className="scroll-mt-6">
      <h2 id={headingId} className="meta-label mb-2 px-1">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One label + hint on the left, a control on the right. Rows divide inside a Card. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsCard({ children }: { children: ReactNode }) {
  return <Card className="divide-y divide-border-subtle">{children}</Card>;
}
