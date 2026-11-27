import { NotebookPen } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useNotebooksStore } from '@/store/notebooks';
import { filterNotebooks } from './filter';
import { NewNotebookCard, NotebookCard } from './NotebookCard';
import { RecentChats } from './RecentChats';

/** The notebook grid and recent chats, or one card that explains notebooks when there are none. */
export function NotebooksHome() {
  const { t } = useTranslation();
  const notebooks = useNotebooksStore((s) => s.notebooks);
  const loaded = useNotebooksStore((s) => s.loaded);
  const error = useNotebooksStore((s) => s.error);
  const query = useNotebooksStore((s) => s.query);
  const open = useNotebooksStore((s) => s.open);
  const setCreating = useNotebooksStore((s) => s.setCreating);
  const create = () => setCreating(true);
  // Back from a notebook, what changed in it (updated date, new chats) shows up.
  useEffect(() => {
    void useNotebooksStore.getState().load();
    void useNotebooksStore.getState().loadRecent();
  }, []);
  const shown = filterNotebooks(notebooks, query);
  const searching = query.trim() !== '';
  return (
    <Page width="full">
      <PageHeader title={t('nav.notebooks')} />
      {error && <p className="mb-4 text-callout text-danger">{t(error)}</p>}
      {loaded && notebooks.length === 0 && (
        <Card className="max-w-xl p-6">
          <NotebookPen
            size={28}
            strokeWidth={1.4}
            aria-hidden="true"
            className="mb-3 text-accent-icon"
          />
          <h2 className="text-title3 text-fg">{t('notebooks.empty.title')}</h2>
          <p className="mt-1 text-body text-fg-muted">{t('notebooks.empty.body')}</p>
          <Button variant="prominent" size="lg" className="mt-5" onClick={create}>
            {t('notebooks.new')}
          </Button>
        </Card>
      )}
      {notebooks.length > 0 && searching && shown.length === 0 && (
        <p role="status" className="text-body text-fg-muted">
          {t('notebooks.search.empty', { query: query.trim() })}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
          {shown.map((notebook) => (
            <li key={notebook.id} className="flex flex-col *:flex-1">
              <NotebookCard notebook={notebook} onOpen={() => void open(notebook.id)} />
            </li>
          ))}
          {!searching && (
            <li className="flex flex-col *:flex-1">
              <NewNotebookCard onClick={create} />
            </li>
          )}
        </ul>
      )}
      <RecentChats />
    </Page>
  );
}
