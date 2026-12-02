import { describe, expect, it } from 'vitest';
import { toErrorCode } from './errors';
import { notebookErrorKey } from './notebooks';

describe('vault_changed', () => {
  it('is a library error with its own message, not the generic or the busy one', () => {
    expect(toErrorCode('vault_changed')).toBe('vault_changed');
    expect(notebookErrorKey('vault_changed')).toBe('library.error.vault_changed');
    expect(notebookErrorKey('busy')).toBe('notebooks.error.busy');
  });
});
