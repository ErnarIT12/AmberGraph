import conf from '../../src-tauri/tauri.conf.json';
import { describe, expect, it } from 'vitest';

describe('Tauri CSP', () => {
  it('is unchanged: KaTeX needs no script, remote font or remote style allowance', () => {
    expect(conf.app.security.csp).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: http://asset.localhost data: blob:; font-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
    );
  });
});
