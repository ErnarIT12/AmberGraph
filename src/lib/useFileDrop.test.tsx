import { emit } from '@tauri-apps/api/event';
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetTauri } from '@/test/tauri';
import { useFileDrop } from './useFileDrop';

afterEach(resetTauri);

const position = { x: 0, y: 0 };

describe('useFileDrop', () => {
  it('does nothing outside Tauri', () => {
    const onDrop = vi.fn();
    const { result } = renderHook(() => useFileDrop(onDrop));
    expect(result.current).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('tracks dragging and passes only supported files on drop', async () => {
    mockWindows('main');
    mockIPC(() => undefined, { shouldMockEvents: true });
    const onDrop = vi.fn();
    const { result, unmount } = renderHook(() => useFileDrop(onDrop));
    // Registration is asynchronous; retry until the listener is attached.
    await waitFor(async () => {
      await act(() => emit('tauri://drag-enter', { paths: ['/a/x.md'], position }));
      expect(result.current).toBe(true);
    });

    await act(() => emit('tauri://drag-leave'));
    expect(result.current).toBe(false);

    await act(() => emit('tauri://drag-enter', { paths: ['/a/x.docx'], position }));
    expect(result.current).toBe(false);

    await act(() =>
      emit('tauri://drag-drop', { paths: ['/a/x.md', '/a/y.docx', '/a/Z.PDF'], position }),
    );
    expect(onDrop).toHaveBeenCalledWith(['/a/x.md', '/a/Z.PDF'], 1);

    await act(() => emit('tauri://drag-drop', { paths: ['/a/only.docx'], position }));
    expect(onDrop).toHaveBeenLastCalledWith([], 1);
    expect(onDrop).toHaveBeenCalledTimes(2);

    // The mocked event plugin has no unregisterListener; unmounting calls it.
    Object.assign(window.__TAURI_EVENT_PLUGIN_INTERNALS__, { unregisterListener: () => undefined });
    unmount();
  });
});
