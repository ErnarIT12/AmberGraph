export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 2;
const ZOOM_STEP = 0.2;
export const ZOOM_FIT = 1;

/** One zoom step in or out, clamped to the allowed range and free of float drift. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = Math.round((zoom + direction * ZOOM_STEP) * 100) / 100;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
}

export const clampZoom = (zoom: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

export interface Pan {
  x: number;
  y: number;
}

interface Box {
  width: number;
  height: number;
}

interface Rect extends Box {
  x: number;
  y: number;
}

/** A small graph fills the canvas but is not blown up past this. */
export const MAX_FIT = 1.5;

/** How many px one graph unit takes when the view box is fitted into the box (at zoom 1). */
export function fitScale(viewBox: Rect, box: Box): number {
  return Math.min(MAX_FIT, box.width / viewBox.width, box.height / viewBox.height);
}

/** Where a graph point lands in the box, in px from its top-left, before zoom and pan. */
function fitted(point: Pan, viewBox: Rect, box: Box): Pan {
  const scale = fitScale(viewBox, box);
  return {
    x: (box.width - viewBox.width * scale) / 2 + (point.x - viewBox.x) * scale,
    y: (box.height - viewBox.height * scale) / 2 + (point.y - viewBox.y) * scale,
  };
}

/** Where a graph point is on screen (px from the box's top-left): zoom is about the box centre. */
export function screenPoint(point: Pan, viewBox: Rect, box: Box, zoom: number, pan: Pan): Pan {
  const at = fitted(point, viewBox, box);
  return {
    x: box.width / 2 + (at.x - box.width / 2) * zoom + pan.x,
    y: box.height / 2 + (at.y - box.height / 2) * zoom + pan.y,
  };
}

/** The pan (px, applied outside the zoom) that puts a graph point in the middle of the box. */
export function panToPoint(point: Pan, viewBox: Rect, box: Box, zoom: number): Pan {
  const at = fitted(point, viewBox, box);
  return {
    x: (box.width / 2 - at.x) * zoom,
    y: (box.height / 2 - at.y) * zoom,
  };
}

/** The pan that keeps the graph point under the cursor still while the zoom changes. */
export function zoomAround(pan: Pan, zoom: number, next: number, cursor: Pan): Pan {
  const ratio = next / zoom;
  return { x: cursor.x - (cursor.x - pan.x) * ratio, y: cursor.y - (cursor.y - pan.y) * ratio };
}
