import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEntStore } from '@/store/ent';
import { useTimeOnScreen } from './useTimeOnScreen';

const initial = useEntStore.getState();

afterEach(() => {
  useEntStore.setState(initial, true);
  Reflect.deleteProperty(document, 'hidden');
  vi.unstubAllGlobals();
});

describe('time on screen', () => {
  it('is counted only while both the window and the view can be seen', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    let boxes = 0;
    const element = document.createElement('div');
    element.getClientRects = () => ({ length: boxes }) as DOMRectList;
    const view = { current: element };
    const watch = vi.fn();
    const unwatch = vi.fn();
    useEntStore.setState({ watch, unwatch });

    const hook = renderHook(() => useTimeOnScreen('nb', ['t1'], view));
    // Mounted, but hidden.
    expect(watch).not.toHaveBeenCalled();
    boxes = 1;
    resized();
    resized();
    expect(watch.mock.calls).toEqual([['nb', ['t1']]]);
    boxes = 0;
    unwatch.mockClear();
    resized();
    expect(unwatch).toHaveBeenCalledOnce();

    boxes = 1;
    resized();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    unwatch.mockClear();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(unwatch).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenCalledTimes(2);
    hook.unmount();
  });
});
