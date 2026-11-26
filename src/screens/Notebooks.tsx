import { useEffect } from 'react';
import { useNotebooksStore } from '@/store/notebooks';
import { NewNotebookSheet } from './notebooks/NewNotebookSheet';
import { NotebookView } from './notebooks/NotebookView';
import { NotebooksHome } from './notebooks/NotebooksHome';

export function Notebooks() {
  const creating = useNotebooksStore((s) => s.creating);
  const notebook = useNotebooksStore((s) => s.notebooks.find((n) => n.id === s.openId));
  useEffect(() => {
    void useNotebooksStore.getState().load();
  }, []);
  return (
    <>
      {notebook ? <NotebookView notebook={notebook} /> : <NotebooksHome />}
      {creating && <NewNotebookSheet />}
    </>
  );
}
