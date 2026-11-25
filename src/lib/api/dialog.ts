import { open } from '@tauri-apps/plugin-dialog';
import { DOCUMENT_EXTENSIONS } from '../path';
import { isTauri } from '../tauri';

/** Native file picker for documents. Empty when cancelled or outside Tauri. */
export async function pickFiles(): Promise<string[]> {
  if (!isTauri()) return [];
  const picked = await open({
    multiple: true,
    filters: [{ name: 'Documents', extensions: [...DOCUMENT_EXTENSIONS] }],
  });
  return picked ?? [];
}

/** Native folder picker. Null when cancelled or outside Tauri. */
export async function pickFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  return await open({ directory: true });
}
