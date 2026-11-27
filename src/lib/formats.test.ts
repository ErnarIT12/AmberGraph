import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_EXTENSIONS } from './path';

/** The backend's list is the source of truth; the picker and the drop filter must match it. */
describe('DOCUMENT_EXTENSIONS', () => {
  it('matches EXTENSIONS in src-tauri/src/library/formats.rs', () => {
    const rust = readFileSync(resolve(process.cwd(), 'src-tauri/src/library/formats.rs'), 'utf8');
    const list = /pub const EXTENSIONS:\s*&\[&str\]\s*=\s*&\[([^\]]*)\]/.exec(rust);
    expect(list).not.toBeNull();
    const backend = [...(list?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(DOCUMENT_EXTENSIONS)).toEqual(new Set(backend));
    expect(new Set(backend).size).toBe(backend.length);
  });
});
