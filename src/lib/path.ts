/** Shortens a long path to about `max` characters by cutting the middle, keeping both ends. */
export function middleTruncate(path: string, max: number): string {
  const chars = [...path];
  if (chars.length <= max) return path;
  const keep = Math.max(max - 1, 2);
  const head = Math.ceil(keep / 2);
  const tail = keep - head;
  return `${chars.slice(0, head).join('')}…${chars.slice(chars.length - tail).join('')}`;
}

/** Last path segment, for either separator. */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** Only these file types can be imported; the picker and the native drop filter to them. */
export const DOCUMENT_EXTENSIONS = ['md', 'txt', 'pdf'] as const;

/** Splits dropped paths into importable files and the number of others (other types, folders). */
export function partitionDropped(paths: string[]): { supported: string[]; rejected: number } {
  const supported = paths.filter(isSupportedDocument);
  return { supported, rejected: paths.length - supported.length };
}

export function isSupportedDocument(path: string): boolean {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return path.includes('.') && (DOCUMENT_EXTENSIONS as readonly string[]).includes(extension);
}
