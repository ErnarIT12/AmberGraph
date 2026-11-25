import { describe, expect, it } from 'vitest';
import { memoryLevel } from './memory';

describe('memoryLevel', () => {
  it.each([
    [null, 'new'],
    [0.95, 'strong'],
    [0.9, 'strong'],
    [0.89, 'good'],
    [0.7, 'good'],
    [0.69, 'fading'],
    [0.5, 'fading'],
    [0.49, 'weak'],
    [0, 'weak'],
  ] as const)('maps %s to %s', (retention, level) => {
    expect(memoryLevel(retention)).toBe(level);
  });
});
