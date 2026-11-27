/** The backend refuses pasted text above 2 MB (UTF-8 bytes). */
export const MAX_PASTED_BYTES = 2 * 1024 * 1024;

export function pastedTextBytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** True when the text is over the limit; encodes only when the length alone can't tell. */
export function isPastedTextTooLarge(text: string): boolean {
  // A UTF-16 code unit takes 1 to 3 UTF-8 bytes.
  if (text.length > MAX_PASTED_BYTES) return true;
  if (text.length * 3 <= MAX_PASTED_BYTES) return false;
  return pastedTextBytes(text) > MAX_PASTED_BYTES;
}

/** Characters as people count them (code points), without building an array of the text. */
export function countChars(text: string): number {
  let count = text.length;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xdc00 && unit <= 0xdfff) count--;
  }
  return count;
}
