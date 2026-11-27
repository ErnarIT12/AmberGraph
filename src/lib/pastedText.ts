/** The backend refuses pasted text above 2 MB (UTF-8 bytes). */
export const MAX_PASTED_BYTES = 2 * 1024 * 1024;

export function pastedTextBytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
