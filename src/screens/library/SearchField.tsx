import { forwardRef } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
}

/** Capsule search field for the toolbar. Esc clears it. */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  { value, onChange },
  ref,
) {
  const { t } = useTranslation();
  return (
    <div className="focus-ring-within glass-chip flex h-8 w-52 min-w-28 shrink items-center gap-2 rounded-full pl-3 pr-1.5 text-fg-muted">
      <Search size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            onChange('');
          }
        }}
        aria-label={t('library.search.label')}
        placeholder={t('library.search.placeholder')}
        autoComplete="off"
        spellCheck={false}
        className="min-w-0 flex-1 appearance-none bg-transparent text-callout text-fg outline-none placeholder:text-fg-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={t('library.search.clear')}
          className="focus-ring flex size-5 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
        >
          <X size={12} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
    </div>
  );
});
