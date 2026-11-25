import { useRef, useState, type KeyboardEvent } from 'react';
import { TextField } from '@/components/ui/TextField';
import { cn } from '@/lib/cn';

type Field = HTMLInputElement | HTMLTextAreaElement;

const focusAndSelect = (node: Field | null) => {
  node?.focus();
  node?.select();
};

interface InlineEditProps {
  value: string;
  /** Accessible name of the editor. */
  label: string;
  /** Tooltip of the text that opens the editor. */
  hint: string;
  multiline?: boolean;
  /** Styles the text shown while not editing. */
  className?: string;
  onCommit: (value: string) => void;
}

/** Text that turns into a field on click. Enter or leaving the field commits, Esc cancels. */
export function InlineEdit({
  value,
  label,
  hint,
  multiline = false,
  className,
  onCommit,
}: InlineEditProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  // Esc and Enter unmount the field, which can also blur it: only the first outcome counts.
  const finished = useRef(false);

  if (!editing) {
    return (
      <button
        type="button"
        title={hint}
        onClick={() => {
          finished.current = false;
          setText(value);
          setEditing(true);
        }}
        className={cn('focus-ring block w-full rounded-thumb text-left', className)}
      >
        {value}
      </button>
    );
  }

  const finish = (commit: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    const next = text.trim();
    if (commit && next && next !== value) onCommit(next);
  };

  const common = {
    value: text,
    'aria-label': label,
    ref: focusAndSelect,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
    onBlur: () => finish(true),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        finish(false);
      } else if (event.key === 'Enter' && !(multiline && event.shiftKey)) {
        event.preventDefault();
        finish(true);
      }
    },
  };

  return multiline ? (
    <textarea
      {...common}
      rows={4}
      className="focus-ring w-full resize-none rounded-control border-[0.5px] border-border bg-btn px-2.5 py-1.5 text-callout text-fg shadow-button"
    />
  ) : (
    <TextField {...common} className="text-body font-semibold" />
  );
}
