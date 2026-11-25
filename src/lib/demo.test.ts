import { afterEach, describe, expect, it } from 'vitest';
import { isDemo } from './demo';

afterEach(() => window.history.replaceState(null, '', '/'));

describe('isDemo', () => {
  it('is off by default', () => {
    expect(isDemo()).toBe(false);
  });

  it('turns on only for ?demo=1', () => {
    window.history.replaceState(null, '', '/?demo=1');
    expect(isDemo()).toBe(true);
    window.history.replaceState(null, '', '/?demo=0');
    expect(isDemo()).toBe(false);
  });
});
