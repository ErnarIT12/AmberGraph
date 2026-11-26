import { CalendarClock, ChevronRight, Target, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { TextField } from '@/components/ui/TextField';
import type { Notebook } from '@/lib/api/notebooks';
import { cn } from '@/lib/cn';
import { useNotebooksStore } from '@/store/notebooks';
import { examText } from './exam';

const ICON = { size: 14, strokeWidth: 1.6, 'aria-hidden': true } as const;

interface EditableProps {
  value: string;
  type?: 'text' | 'date';
  label: string;
  /** What the resting state shows; the field replaces it while editing. */
  children: ReactNode;
  onCommit: (value: string) => void;
  className?: string;
}

/** Text that turns into a field on click. Enter or blur commits, Esc cancels. */
function Editable({ value, type = 'text', label, children, onCommit, className }: EditableProps) {
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  if (!editing) {
    return (
      <button
        type="button"
        aria-label={label}
        onClick={() => setEditing(true)}
        className={cn(
          'focus-ring -mx-1.5 flex min-w-0 items-center gap-1.5 rounded-control px-1.5 py-0.5 text-left text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg',
          className,
        )}
      >
        {children}
      </button>
    );
  }
  const finish = (next: string) => {
    setEditing(false);
    if (!cancelled.current && next !== value) onCommit(next);
    cancelled.current = false;
  };
  return (
    <TextField
      autoFocus
      type={type}
      aria-label={label}
      defaultValue={value}
      className={cn('h-6 text-callout', type === 'date' ? 'w-40' : 'max-w-md flex-1')}
      onBlur={(event) => finish(event.currentTarget.value.trim())}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** Goal and exam countdown, editable in place, with what the tutor has learned about the student. */
export function GoalBar({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const update = useNotebooksStore((s) => s.update);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (patch: Parameters<typeof update>[1]) =>
    setError(await update(notebook.id, patch));
  const prefs = notebook.preferences;

  return (
    <div className="px-(--gutter) pb-3">
      <div className="flex min-h-7 flex-wrap items-center gap-x-5 gap-y-1">
        <Editable
          value={notebook.goal}
          label={notebook.goal ? t('notebooks.goal.edit') : t('notebooks.goal.add')}
          onCommit={(goal) => void save({ goal })}
          className="max-w-xl"
        >
          <Target {...ICON} className="shrink-0" />
          <span className={cn('truncate', !notebook.goal && 'text-fg-faint')}>
            {notebook.goal || t('notebooks.goal.add')}
          </span>
        </Editable>
        <span className="flex items-center gap-1">
          <Editable
            value={notebook.exam_date ?? ''}
            type="date"
            label={notebook.exam_date ? t('notebooks.goal.editExam') : t('notebooks.goal.addExam')}
            onCommit={(date) => void save({ exam_date: date || null })}
          >
            <CalendarClock {...ICON} className="shrink-0" />
            <span className={cn('whitespace-nowrap', !notebook.exam_date && 'text-fg-faint')}>
              {notebook.exam_date
                ? t('notebooks.exam.label', { when: examText(t, notebook.exam_date) })
                : t('notebooks.goal.addExam')}
            </span>
          </Editable>
          {notebook.exam_date && (
            <IconButton
              label={t('notebooks.goal.clearExam')}
              icon={<X size={12} strokeWidth={1.8} aria-hidden="true" />}
              className="size-5"
              onClick={() => void save({ exam_date: null })}
            />
          )}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="tutor-knows"
          onClick={() => setOpen(!open)}
          className="focus-ring -mx-1.5 ml-auto flex items-center gap-1 rounded-control px-1.5 py-0.5 text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
        >
          <ChevronRight
            size={14}
            strokeWidth={1.8}
            aria-hidden="true"
            className={cn('transition-transform duration-120 ease-out', open && 'rotate-90')}
          />
          {t('notebooks.prefs.summary')}
          {prefs.length > 0 && <span className="tabular-nums">({prefs.length})</span>}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-callout text-danger">
          {t(error)}
        </p>
      )}
      {open && (
        <div id="tutor-knows" className="mt-2 rounded-control bg-control px-3 py-2">
          {prefs.length === 0 ? (
            <p className="text-callout text-fg-muted">{t('notebooks.prefs.empty')}</p>
          ) : (
            <ul>
              {prefs.map((text) => (
                <li key={text} className="flex min-h-8 items-center gap-2">
                  <span className="min-w-0 flex-1 text-callout text-fg">{text}</span>
                  <IconButton
                    label={t('notebooks.prefs.forget', { text })}
                    icon={<X size={14} strokeWidth={1.8} aria-hidden="true" />}
                    className="size-6"
                    onClick={() => void save({ preferences: prefs.filter((p) => p !== text) })}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
