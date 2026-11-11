/**
 * Pure zoom / pan math of the image viewer. Coordinates are relative to the
 * viewer's center (the transform origin); `scale` 1 = the image fits the
 * viewer. Marked as worklets so gesture callbacks can run them on the UI
 * thread; in Jest they're plain functions.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 6;
/** Double tap zooms to this. */
export const DOUBLE_TAP_SCALE = 2.5;

/** The image's size when it fits (contain) the viewer at scale 1. */
export function fitSize(viewer: Size, image: Size): Size {
  'worklet';
  if (image.width <= 0 || image.height <= 0) {
    return viewer;
  }
  const ratio = Math.min(
    viewer.width / image.width,
    viewer.height / image.height,
  );
  return { width: image.width * ratio, height: image.height * ratio };
}

export function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

/**
 * Keeps the zoomed image covering the viewer where it's larger than it, and
 * centered where it's smaller.
 */
export function clampOffset(
  offset: Point,
  scale: number,
  fitted: Size,
  viewer: Size,
): Point {
  'worklet';
  const maxX = Math.max(0, (fitted.width * scale - viewer.width) / 2);
  const maxY = Math.max(0, (fitted.height * scale - viewer.height) / 2);
  return { x: clamp(offset.x, -maxX, maxX), y: clamp(offset.y, -maxY, maxY) };
}

/**
 * Offset after zooming from `startScale` to `scale` so the image point that
 * was under `startFocal` ends up under `focal` (fingers can also move while
 * pinching, which pans).
 */
export function zoomOffset(
  startOffset: Point,
  startScale: number,
  scale: number,
  startFocal: Point,
  focal: Point,
): Point {
  'worklet';
  const k = scale / startScale;
  return {
    x: focal.x - (startFocal.x - startOffset.x) * k,
    y: focal.y - (startFocal.y - startOffset.y) * k,
  };
}
