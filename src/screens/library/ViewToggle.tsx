import { LayoutGrid, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';

export type LibraryView = 'list' | 'grid';

const OPTIONS = [
  { value: 'list', icon: List },
  { value: 'grid', icon: LayoutGrid },
] as const;

/** List / grid switch: a glass capsule holding two icon radios. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: LibraryView;
  onChange: (view: LibraryView) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="radiogroup"
      aria-label={t('library.view.label')}
      className="glass-chip flex h-8 items-center gap-0.5 rounded-full p-0.5"
    >
      {OPTIONS.map(({ value: option, icon: Icon }) => {
        const label = t(`library.view.${option}`);
        const selected = option === value;
        return (
          <Tooltip key={option} content={label}>
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={label}
              onClick={() => onChange(option)}
              className={cn(
                'focus-ring flex h-7 w-8 items-center justify-center rounded-full transition-colors duration-120 ease-out',
                selected ? 'bg-active text-fg' : 'text-fg-muted hover:text-fg',
              )}
            >
              <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
