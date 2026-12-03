import { useEffect } from 'react';
import { useEntStore } from '@/store/ent';

/** Counts the time these tasks are on screen; a hidden window counts nothing. */
export function useTimeOnScreen(id: string, taskIds: string[]) {
  const key = taskIds.join(' ');
  useEffect(() => {
    const store = useEntStore.getState();
    const look = () => {
      if (document.hidden) store.unwatch();
      else store.watch(id, key ? key.split(' ') : []);
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      store.unwatch();
    };
  }, [id, key]);
}
