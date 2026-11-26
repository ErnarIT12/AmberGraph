import { NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useNotebooksStore } from '@/store/notebooks';
import { NewNotebookCard, NotebookCard } from './NotebookCard';

/** The notebook grid, or one card that explains notebooks when there are none. */
export function NotebooksHome() {
  const { t } = useTranslation();
  const notebooks = useNotebooksStore((s) => s.notebooks);
  const loaded = useNotebooksStore((s) => s.loaded);
  const error = useNotebooksStore((s) => s.error);
  const open = useNotebooksStore((s) => s.open);
  const setCreating = useNotebooksStore((s) => s.setCreating);
  const create = () => setCreating(true);
  return (
    <Page width="wide">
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
      {notebooks.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
          {notebooks.map((notebook) => (
            <li key={notebook.id} className="flex flex-col *:flex-1">
              <NotebookCard notebook={notebook} onOpen={() => void open(notebook.id)} />
            </li>
          ))}
          <li className="flex flex-col *:flex-1">
            <NewNotebookCard onClick={create} />
          </li>
        </ul>
      )}
    </Page>
  );
}
