import type { ReactNode } from 'react';

/** A labelled form field of a sheet. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-callout font-medium text-fg">{label}</span>
      {children}
    </label>
  );
}
