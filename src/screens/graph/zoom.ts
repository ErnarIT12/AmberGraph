export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 2;
const ZOOM_STEP = 0.2;
export const ZOOM_FIT = 1;

/** One zoom step in or out, clamped to the allowed range and free of float drift. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = Math.round((zoom + direction * ZOOM_STEP) * 100) / 100;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
}

export interface Pan {
  x: number;
  y: number;
}

/**
 * The pan (px, applied before the zoom about the canvas centre) that brings a graph point to the
 * middle of the canvas, leaving `insetRight` px free on the right for the detail panel. The SVG
 * is fitted into the canvas, so the point's screen position follows from the view box.
 */
export function panToPoint(
  point: { x: number; y: number },
  viewBox: { x: number; y: number; width: number; height: number },
  canvas: { width: number; height: number },
  zoom: number,
  insetRight = 0,
): Pan {
  const scale = Math.min(canvas.width / viewBox.width, canvas.height / viewBox.height);
  const px = (canvas.width - viewBox.width * scale) / 2 + (point.x - viewBox.x) * scale;
  const py = (canvas.height - viewBox.height * scale) / 2 + (point.y - viewBox.y) * scale;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const targetX = (canvas.width - insetRight) / 2;
  return { x: targetX - cx - (px - cx) * zoom, y: cy - cy - (py - cy) * zoom };
}
