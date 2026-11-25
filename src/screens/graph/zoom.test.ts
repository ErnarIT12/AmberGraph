import { describe, expect, it } from 'vitest';
import { panToPoint, stepZoom, ZOOM_FIT, ZOOM_MAX, ZOOM_MIN } from './zoom';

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

describe('panToPoint', () => {
  const viewBox = { x: 0, y: 0, width: 200, height: 100 };
  const canvas = { width: 400, height: 200 };

  it('needs no pan for the middle of the view at 100%', () => {
    expect(panToPoint({ x: 100, y: 50 }, viewBox, canvas, 1)).toEqual({ x: 0, y: 0 });
  });

  it('moves a point to the centre, at any zoom', () => {
    // Scale 2: the point (150, 25) sits at (300, 50); zoomed 1.5x about (200, 100) it sits at (350, 25).
    const pan = panToPoint({ x: 150, y: 25 }, viewBox, canvas, 1.5);
    expect(350 + pan.x).toBeCloseTo(200);
    expect(25 + pan.y).toBeCloseTo(100);
  });

  it('centres in the free area when the panel takes space on the right', () => {
    const pan = panToPoint({ x: 100, y: 50 }, viewBox, canvas, 1, 100);
    expect(200 + pan.x).toBeCloseTo(150);
  });

  it('accounts for the letterbox of a view box with another aspect ratio', () => {
    // A square box in a wide canvas: scale 1, 100px of margin on each side.
    const square = { x: 0, y: 0, width: 200, height: 200 };
    const wide = { width: 400, height: 200 };
    expect(panToPoint({ x: 0, y: 100 }, square, wide, 1)).toEqual({ x: 100, y: 0 });
  });
});
