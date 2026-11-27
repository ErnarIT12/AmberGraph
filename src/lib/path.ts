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
export const DOCUMENT_EXTENSIONS = [
  'md',
  'txt',
  'pdf',
  'docx',
  'pptx',
  'html',
  'htm',
  'epub',
  'odt',
  'odp',
  'rtf',
  'csv',
  'tsv',
  'xlsx',
  'tex',
  'json',
  'yaml',
  'yml',
  'xml',
  'py',
  'js',
  'ts',
  'tsx',
  'jsx',
  'rs',
  'c',
  'cpp',
  'h',
  'java',
  'go',
  'sql',
] as const;

/** Splits dropped paths into importable files and the number of others (other types, folders). */
export function partitionDropped(paths: string[]): { supported: string[]; rejected: number } {
  const supported = paths.filter(isSupportedDocument);
  return { supported, rejected: paths.length - supported.length };
}

export function isSupportedDocument(path: string): boolean {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return path.includes('.') && (DOCUMENT_EXTENSIONS as readonly string[]).includes(extension);
}

/** A web address Amber can import: http or https with a host. */
export function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

/** A short name for an import result: the file name, or the whole address for a link. */
export function importName(path: string): string {
  return /^https?:\/\//i.test(path) ? path : baseName(path);
}
