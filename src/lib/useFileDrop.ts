import { useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { isSupportedDocument, partitionDropped } from './path';
import { isTauri } from './tauri';

/**
 * Native drag and drop (HTML5 drops carry no real paths inside Tauri). Returns whether a
 * supported file is being dragged over the window; `onDrop` gets the importable file paths and how many other items were dropped.
 * Does nothing outside Tauri.
 */
export function useFileDrop(onDrop: (paths: string[], rejected: number) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const handler = useRef(onDrop);
  useEffect(() => {
    handler.current = onDrop;
  });

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (payload.type === 'enter') {
          setDragging(payload.paths.some(isSupportedDocument));
        } else if (payload.type === 'drop') {
          setDragging(false);
          const { supported, rejected } = partitionDropped(payload.paths);
          if (supported.length > 0 || rejected > 0) handler.current(supported, rejected);
        } else if (payload.type === 'leave') {
          setDragging(false);
        }
      })
      .then((stop) => {
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return dragging;
}
