/** True on macOS, where shortcuts use Cmd instead of Ctrl. */
export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

/** Label for the primary modifier key as shown in shortcut hints. */
export function modKeyLabel(): string {
  return isMac() ? '⌘' : 'Ctrl';
}
