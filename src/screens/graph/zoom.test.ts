import { describe, expect, it } from 'vitest';
import {
  fitScale,
  MAX_FIT,
  panToPoint,
  screenPoint,
  stepZoom,
  ZOOM_FIT,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomAround,
} from './zoom';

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

describe('fit, pan and zoom geometry', () => {
  const viewBox = { x: 0, y: 0, width: 200, height: 100 };
  const box = { width: 400, height: 200 };

  it('fits the view box and centres what is left over', () => {
    expect(fitScale({ ...viewBox, width: 400, height: 200 }, box)).toBe(1);
    expect(fitScale({ x: 0, y: 0, width: 200, height: 200 }, box)).toBe(1);
  });

  it('scales a small graph up, but not past MAX_FIT', () => {
    expect(fitScale(viewBox, box)).toBe(MAX_FIT);
    expect(fitScale({ x: 0, y: 0, width: 300, height: 100 }, box)).toBeCloseTo(4 / 3);
  });

  it('needs no pan for the middle of the view at 100%', () => {
    expect(panToPoint({ x: 100, y: 50 }, viewBox, box, 1)).toEqual({ x: 0, y: 0 });
  });

  it('moves a point to the centre, at any zoom', () => {
    const pan = panToPoint({ x: 150, y: 25 }, viewBox, box, 1.5);
    const at = screenPoint({ x: 150, y: 25 }, viewBox, box, 1.5, pan);
    expect(at.x).toBeCloseTo(200);
    expect(at.y).toBeCloseTo(100);
  });

  it('accounts for the letterbox of a view box with another aspect ratio', () => {
    // A square box in a wide canvas: scale 1, 100px of margin on each side.
    const square = { x: 0, y: 0, width: 200, height: 200 };
    expect(screenPoint({ x: 0, y: 100 }, square, box, 1, { x: 0, y: 0 })).toEqual({
      x: 100,
      y: 100,
    });
  });

  it('keeps the point under the cursor still while zooming', () => {
    const cursor = { x: 120, y: -40 }; // px from the box centre
    const before = { x: 30, y: 10 };
    const next = zoomAround(before, 1, 1.6, cursor);
    // The unzoomed spot under the cursor: (cursor - pan) / zoom.
    expect((cursor.x - before.x) / 1).toBeCloseTo((cursor.x - next.x) / 1.6);
    expect((cursor.y - before.y) / 1).toBeCloseTo((cursor.y - next.y) / 1.6);
    expect(zoomAround(before, 1.6, 1.6, cursor)).toEqual(before);
  });
});
