import { describe, expect, it } from 'vitest';
import { stepZoom, ZOOM_FIT, ZOOM_MAX, ZOOM_MIN } from './zoom';

describe('stepZoom', () => {
  it('steps by 20% without float drift', () => {
    let zoom = ZOOM_FIT;
    for (let i = 0; i < 3; i++) zoom = stepZoom(zoom, 1);
    expect(zoom).toBe(1.6);
  });

  it('clamps to the allowed range', () => {
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
  });
});
