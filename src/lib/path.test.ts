import { describe, expect, it } from 'vitest';
import {
  baseName,
  importName,
  isHttpUrl,
  isSupportedDocument,
  middleTruncate,
  partitionDropped,
} from './path';

describe('middleTruncate', () => {
  it('leaves short paths alone', () => {
    expect(middleTruncate('/home/a', 20)).toBe('/home/a');
  });

  it('keeps both ends and never exceeds the limit', () => {
    const path = '/Users/someone/Documents/Amber/Library/Course notes';
    const short = middleTruncate(path, 24);
    expect([...short]).toHaveLength(24);
    expect(short.startsWith('/Users/some')).toBe(true);
    expect(short.endsWith('urse notes')).toBe(true);
    expect(short).toContain('…');
  });

  it('does not split emoji or Cyrillic', () => {
    const short = middleTruncate('/дом/😀😀😀😀😀😀😀😀/Қазақша', 10);
    expect(() => encodeURIComponent(short)).not.toThrow();
    expect([...short]).toHaveLength(10);
  });
});

describe('isSupportedDocument', () => {
  it.each([
    'a.md',
    'B.TXT',
    '/x/y.pdf',
    'C:\\n\\Файл.Pdf',
    'lecture.docx',
    'Deck.PPTX',
    'book.epub',
    'T.CSV',
    'main.py',
    'App.tsx',
  ])('accepts %s', (path) => {
    expect(isSupportedDocument(path)).toBe(true);
  });

  it.each(['a.zip', 'run.exe', 'md', '/folder', 'notes.md.bak', ''])('rejects %s', (path) => {
    expect(isSupportedDocument(path)).toBe(false);
  });
});

describe('baseName', () => {
  it('handles both separators', () => {
    expect(baseName('/a/b/c.md')).toBe('c.md');
    expect(baseName('C:\\a\\b.txt')).toBe('b.txt');
    expect(baseName('plain.pdf')).toBe('plain.pdf');
  });
});

describe('partitionDropped', () => {
  it('keeps supported files and counts everything else', () => {
    expect(partitionDropped(['/a.md', '/b.zip', '/Folder', '/c.PDF', '/d.txt'])).toEqual({
      supported: ['/a.md', '/c.PDF', '/d.txt'],
      rejected: 2,
    });
    expect(partitionDropped([])).toEqual({ supported: [], rejected: 0 });
  });
});

describe('isHttpUrl', () => {
  it.each(['https://example.com/a?b=1', ' http://example.com ', 'http://127.0.0.1:8080/x'])(
    'accepts %s',
    (text) => expect(isHttpUrl(text)).toBe(true),
  );

  it.each([
    '',
    'example.com',
    'ftp://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://',
  ])('rejects %s', (text) => expect(isHttpUrl(text)).toBe(false));
});

describe('importName', () => {
  it('shows a file name, but a link in full', () => {
    expect(importName('/a/b/c.docx')).toBe('c.docx');
    expect(importName('https://example.com/a/b')).toBe('https://example.com/a/b');
  });
});
