import { useEffect, type RefObject } from 'react';
import { useEntStore } from '@/store/ent';

/** Counts the time these tasks are on screen: not in a hidden window, nor in a hidden view. */
export function useTimeOnScreen(id: string, taskIds: string[], view: RefObject<Element | null>) {
  const key = taskIds.join(' ');
  useEffect(() => {
    const store = useEntStore.getState();
    const element = view.current;
    let seen: boolean | null = null;
    const look = () => {
      const visible = !document.hidden && !!element?.getClientRects().length;
      // Watching again would restart the clock for nothing.
      if (visible === seen) return;
      seen = visible;
      if (visible) store.watch(id, key ? key.split(' ') : []);
      else store.unwatch();
    };
    look();
    document.addEventListener('visibilitychange', look);
    // A view that is hidden loses its size.
    const sizes = new ResizeObserver(look);
    if (element) sizes.observe(element);
    return () => {
      sizes.disconnect();
      document.removeEventListener('visibilitychange', look);
      store.unwatch();
    };
  }, [id, key, view]);
}
