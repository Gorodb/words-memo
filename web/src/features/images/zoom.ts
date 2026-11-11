/**
 * Pure zoom / pan math of the image viewer, kept separate so it can be unit
 * tested. The image is drawn centered in the viewport at its "fit" size,
 * then moved by (x, y) and scaled by `scale` around its center.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ZoomState {
  /** Relative to the fit size: 1 = fit. */
  scale: number;
  /** Offset of the image center from the viewport center, in pixels. */
  x: number;
  y: number;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;
/** What a button or key press zooms by. */
export const ZOOM_STEP = 1.5;
/** Double click toggles between fit and this. */
export const DOUBLE_CLICK_SCALE = 2;

export const FIT: ZoomState = { scale: 1, x: 0, y: 0 };

/**
 * Pixels on screen per image pixel at fit: the whole image fits the
 * viewport, and small images aren't blown up past their own size.
 */
export function fitRatio(image: Size, view: Size): number {
  if (image.width <= 0 || image.height <= 0 || view.width <= 0 || view.height <= 0) {
    return 1;
  }
  return Math.min(view.width / image.width, view.height / image.height, 1);
}

/** Zoom shown to the user: screen pixels per image pixel, in percent. */
export function zoomPercent(state: ZoomState, image: Size, view: Size): number {
  return Math.round(fitRatio(image, view) * state.scale * 100);
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Keeps the image covering the viewport on each axis where it's larger than
 * the viewport, and centered where it's smaller, so it can't be dragged out
 * of view.
 */
export function clampPan(state: ZoomState, image: Size, view: Size): ZoomState {
  const ratio = fitRatio(image, view) * state.scale;
  const limitX = Math.max(0, (image.width * ratio - view.width) / 2);
  const limitY = Math.max(0, (image.height * ratio - view.height) / 2);
  return {
    scale: state.scale,
    x: clamp(state.x, -limitX, limitX) || 0,
    y: clamp(state.y, -limitY, limitY) || 0,
  };
}

/**
 * Zooms by `factor`, keeping the image point under `at` (relative to the
 * viewport center) where it is. Scale is clamped to MIN_SCALE…MAX_SCALE.
 */
export function zoomAt(
  state: ZoomState,
  factor: number,
  at: Point,
  image: Size,
  view: Size,
): ZoomState {
  const scale = clamp(state.scale * factor, MIN_SCALE, MAX_SCALE);
  const k = scale / state.scale;
  return clampPan(
    { scale, x: at.x - (at.x - state.x) * k, y: at.y - (at.y - state.y) * k },
    image,
    view,
  );
}

export function panBy(
  state: ZoomState,
  dx: number,
  dy: number,
  image: Size,
  view: Size,
): ZoomState {
  return clampPan({ ...state, x: state.x + dx, y: state.y + dy }, image, view);
}

/** Double click: back to fit when zoomed in, else DOUBLE_CLICK_SCALE at `at`. */
export function toggleZoom(
  state: ZoomState,
  at: Point,
  image: Size,
  view: Size,
): ZoomState {
  if (state.scale > MIN_SCALE) {
    return FIT;
  }
  return zoomAt(state, DOUBLE_CLICK_SCALE / state.scale, at, image, view);
}

/**
 * Zoom factor of a wheel event. A trackpad pinch arrives as ctrl + wheel with
 * small deltas, so it gets a higher sensitivity than a mouse wheel.
 */
export function wheelFactor(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-pixels * (ctrlKey ? 0.01 : 0.002));
}

export function isZoomed(state: ZoomState): boolean {
  return state.scale > MIN_SCALE + 1e-6;
}
