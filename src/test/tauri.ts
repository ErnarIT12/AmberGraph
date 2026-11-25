import { clearMocks } from '@tauri-apps/api/mocks';

/** Undoes `mockIPC`: `clearMocks` leaves the `__TAURI_INTERNALS__` object, which `isTauri` checks. */
export function resetTauri(): void {
  clearMocks();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  Reflect.deleteProperty(window, '__TAURI_EVENT_PLUGIN_INTERNALS__');
}
