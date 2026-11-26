import { useEffect } from 'react';
import { useNotebooksStore } from '@/store/notebooks';
import { NewNotebookSheet } from './notebooks/NewNotebookSheet';
import { NotebooksHome } from './notebooks/NotebooksHome';

export function Notebooks() {
  const creating = useNotebooksStore((s) => s.creating);
  useEffect(() => {
    void useNotebooksStore.getState().load();
  }, []);
  return (
    <>
      <NotebooksHome />
      {creating && <NewNotebookSheet />}
    </>
  );
}
