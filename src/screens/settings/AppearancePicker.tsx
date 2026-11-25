import { useTranslation } from 'react-i18next';
import { THEME_MODES, type ThemeMode } from '@/store/theme';

/** A tiny window drawn with the tokens of one theme, whatever theme the app is in. */
function Thumb({ theme, className }: { theme: 'light' | 'dark'; className?: string }) {
  return (
    <div
      data-theme={theme}
      aria-hidden="true"
      className={`absolute inset-0 overflow-hidden bg-(image:--wallpaper) ${className ?? ''}`}
    >
      <div className="absolute inset-x-2.5 bottom-0 top-2.5 flex rounded-t-[4px] bg-panel shadow-card">
        <div className="w-4 rounded-tl-[4px] bg-control" />
        <div className="flex flex-1 flex-col gap-1 p-1.5">
          <span className="h-0.5 w-6 rounded-full bg-fg-faint" />
          <span className="h-0.5 w-4 rounded-full bg-fg-faint" />
          <span className="mt-auto size-1.5 rounded-full bg-accent" />
        </div>
      </div>
    </div>
  );
}

function Preview({ mode }: { mode: ThemeMode }) {
  if (mode === 'system') {
    return (
      <>
        <Thumb theme="light" />
        <Thumb theme="dark" className="[clip-path:inset(0_0_0_50%)]" />
      </>
    );
  }
  return <Thumb theme={mode} />;
}

interface AppearancePickerProps {
  label: string;
  value: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}

/** Light / Dark / Auto as three window thumbnails, like System Settings. Native radios. */
export function AppearancePicker({ label, value, onChange }: AppearancePickerProps) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-4">
      {THEME_MODES.map((mode) => (
        <label key={mode} className="flex w-16 flex-col items-center gap-1.5">
          <span className="relative block h-11 w-full">
            <input
              type="radio"
              name="appearance"
              checked={value === mode}
              onChange={() => onChange(mode)}
              className="peer absolute inset-0 z-10 size-full cursor-default opacity-0"
            />
            <span className="absolute inset-0 overflow-hidden rounded-control border-[0.5px] border-border outline-2 outline-offset-2 outline-transparent peer-checked:outline-accent peer-focus-visible:ring-3 peer-focus-visible:ring-accent-ring">
              <Preview mode={mode} />
            </span>
          </span>
          <span
            className={`text-callout ${value === mode ? 'font-medium text-fg' : 'text-fg-muted'}`}
          >
            {t(`theme.${mode}`)}
          </span>
        </label>
      ))}
    </div>
  );
}
