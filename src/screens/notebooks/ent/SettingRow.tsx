import { useId, type ReactNode } from 'react';
import { GroupRow } from '@/components/ui/Group';

interface ControlIds {
  id: string;
  'aria-describedby': string | undefined;
}

/** A row of the start screen: a label with a supporting line, and its control. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  /** Gets the ids that tie the control to the label and the hint. */
  children: (ids: ControlIds) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <GroupRow>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-body text-fg">
          {label}
        </label>
        {hint && (
          <p id={hintId} className="text-footnote text-fg-muted">
            {hint}
          </p>
        )}
      </div>
      {children({ id, 'aria-describedby': hintId })}
    </GroupRow>
  );
}

/** An on/off switch on a native checkbox; the thumb's side tells the state, not only colour. */
export function Switch({
  checked,
  onChange,
  ...ids
}: ControlIds & { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <input
      {...ids}
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="focus-ring relative h-5.5 w-9.5 shrink-0 appearance-none rounded-full border-[0.5px] border-border-strong bg-control transition-colors duration-120 ease-out after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-fg-muted after:transition-transform after:duration-120 checked:bg-accent checked:after:translate-x-4 checked:after:bg-accent-fg"
    />
  );
}
