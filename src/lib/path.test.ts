import { describe, expect, it } from 'vitest';
import { baseName, isSupportedDocument, middleTruncate, partitionDropped } from './path';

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
  it.each(['a.md', 'B.TXT', '/x/y.pdf', 'C:\\n\\Файл.Pdf'])('accepts %s', (path) => {
    expect(isSupportedDocument(path)).toBe(true);
  });

  it.each(['a.docx', 'md', '/folder', 'notes.md.bak', ''])('rejects %s', (path) => {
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
    expect(partitionDropped(['/a.md', '/b.docx', '/Folder', '/c.PDF', '/d.txt'])).toEqual({
      supported: ['/a.md', '/c.PDF', '/d.txt'],
      rejected: 2,
    });
    expect(partitionDropped([])).toEqual({ supported: [], rejected: 0 });
  });
});
