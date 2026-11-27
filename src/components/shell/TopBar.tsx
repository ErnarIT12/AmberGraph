import { ChevronLeft, Plus, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/Button';
import { useAppStore } from '@/store/app';
import { useNotebooksStore } from '@/store/notebooks';
import { JobsIndicator } from './JobsIndicator';
import { NavButtons } from './NavButtons';
import { PaletteButton } from './PaletteButton';

/** Home: logo and name on the left, notebook search, then the app's destinations. */
function HomeBar() {
  const { t } = useTranslation();
  const query = useNotebooksStore((s) => s.query);
  const setQuery = useNotebooksStore((s) => s.setQuery);
  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <span aria-hidden="true" className="flex">
          <Logo variant="mark" />
        </span>
        <span className="hidden text-title3 text-fg sm:inline">{t('app.title')}</span>
      </div>
      <div className="focus-ring-within glass-chip mx-auto flex h-8 w-full max-w-md min-w-0 flex-1 items-center gap-2 rounded-full pl-3 pr-1.5 text-fg-muted">
        <Search size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              setQuery('');
            }
          }}
          aria-label={t('notebooks.search.label')}
          placeholder={t('notebooks.search.placeholder')}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 appearance-none bg-transparent text-callout text-fg outline-none placeholder:text-fg-faint [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('notebooks.search.clear')}
            className="focus-ring flex size-5 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
          >
            <X size={12} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="prominent"
          icon={<Plus size={14} strokeWidth={2} aria-hidden="true" />}
          onClick={() => useNotebooksStore.getState().setCreating(true)}
          className="mr-2"
        >
          {t('notebooks.new')}
        </Button>
        <JobsIndicator />
        <NavButtons />
        <PaletteButton />
      </div>
    </>
  );
}

/** Library, Graph, Settings: "← Back" to where the user came from, the screen's name, its actions. */
function ScreenBar({ slotRef }: { slotRef: (node: HTMLDivElement | null) => void }) {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const goBack = useAppStore((s) => s.goBack);
  return (
    <>
      <Button
        icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
        onClick={goBack}
      >
        {t('nav.back')}
      </Button>
      {route !== 'library' && (
        <p className="min-w-0 truncate text-headline text-fg">{t(`nav.${route}`)}</p>
      )}
      <div ref={slotRef} className="ml-auto flex min-w-0 items-center gap-2" />
      <JobsIndicator />
      <PaletteButton />
    </>
  );
}

/** The bar above every screen except an open notebook (which has its own header). */
export function TopBar({ slotRef }: { slotRef: (node: HTMLDivElement | null) => void }) {
  const home = useAppStore((s) => s.route === 'notebooks');
  return (
    <header className="flex h-(--toolbar-h) shrink-0 items-center gap-3 px-4">
      {home ? <HomeBar /> : <ScreenBar slotRef={slotRef} />}
    </header>
  );
}
