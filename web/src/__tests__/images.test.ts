import { fullHdSize } from '../features/images/prepare';
import {
  clampPan,
  fitRatio,
  FIT,
  isZoomed,
  MAX_SCALE,
  panBy,
  toggleZoom,
  wheelFactor,
  zoomAt,
  zoomPercent,
} from '../features/images/zoom';

const view = { width: 1000, height: 800 };
const big = { width: 4000, height: 2000 }; // fits at 0.25 → 1000 × 500
const small = { width: 200, height: 100 };

describe('fitRatio', () => {
  it('fits large images and keeps small ones at their size', () => {
    expect(fitRatio(big, view)).toBe(0.25);
    expect(fitRatio(small, view)).toBe(1);
    expect(fitRatio({ width: 0, height: 0 }, view)).toBe(1);
  });

  it('shows zoom as screen pixels per image pixel', () => {
    expect(zoomPercent(FIT, big, view)).toBe(25);
    expect(zoomPercent({ scale: 4, x: 0, y: 0 }, big, view)).toBe(100);
  });
});

describe('zoomAt', () => {
  it('keeps the point under the cursor in place', () => {
    const at = { x: 200, y: 100 };
    const next = zoomAt(FIT, 2, at, big, view);
    expect(next.scale).toBe(2);
    // The image point under `at` was 200px right of the image center; now 400px.
    expect(at.x - next.x).toBeCloseTo(400);
    expect(at.y - next.y).toBeCloseTo(200);
  });

  it('clamps the scale', () => {
    expect(zoomAt(FIT, 0.5, { x: 0, y: 0 }, big, view)).toEqual(FIT);
    expect(zoomAt(FIT, 100, { x: 0, y: 0 }, big, view).scale).toBe(MAX_SCALE);
  });

  it('zooming back out to fit centers the image', () => {
    const zoomed = zoomAt(FIT, 3, { x: 300, y: 200 }, big, view);
    expect(zoomAt(zoomed, 1 / 3, { x: -100, y: 0 }, big, view)).toEqual(FIT);
  });
});

describe('clampPan', () => {
  it('keeps the image edges at the viewport edges', () => {
    // At scale 2 the image is 2000 × 1000 on a 1000 × 800 view.
    const state = clampPan({ scale: 2, x: 5000, y: -5000 }, big, view);
    expect(state).toEqual({ scale: 2, x: 500, y: -100 });
  });

  it('centers an axis where the image is smaller than the view', () => {
    expect(clampPan({ scale: 1, x: 40, y: 40 }, big, view)).toEqual(FIT);
  });

  it('panBy moves within the limits', () => {
    const state = { scale: 2, x: 0, y: 0 };
    expect(panBy(state, 100, 50, big, view)).toEqual({ scale: 2, x: 100, y: 50 });
    expect(panBy(state, 900, 900, big, view)).toEqual({ scale: 2, x: 500, y: 100 });
  });
});

describe('toggleZoom', () => {
  it('zooms in to 2× at the point, then back to fit', () => {
    const zoomed = toggleZoom(FIT, { x: 100, y: 0 }, big, view);
    expect(zoomed.scale).toBe(2);
    expect(zoomed.x).toBeCloseTo(-100);
    expect(isZoomed(zoomed)).toBe(true);
    expect(toggleZoom(zoomed, { x: 0, y: 0 }, big, view)).toEqual(FIT);
  });
});

describe('wheelFactor', () => {
  it('zooms in on scroll up and out on scroll down', () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0, false)).toBeLessThan(1);
    expect(wheelFactor(0, 0, true)).toBe(1);
  });

  it('pinch (ctrl) is more sensitive, line deltas count as pixels', () => {
    expect(wheelFactor(-10, 0, true)).toBeCloseTo(wheelFactor(-50, 0, false));
    expect(wheelFactor(3, 1, false)).toBeCloseTo(wheelFactor(48, 0, false));
  });
});

describe('fullHdSize', () => {
  it('fits landscape images into 1920 × 1080, keeping the aspect ratio', () => {
    expect(fullHdSize({ width: 4000, height: 3000 })).toEqual({ width: 1440, height: 1080 });
    expect(fullHdSize({ width: 4000, height: 1000 })).toEqual({ width: 1920, height: 480 });
  });

  it('fits portrait images into 1080 × 1920', () => {
    expect(fullHdSize({ width: 3000, height: 4000 })).toEqual({ width: 1080, height: 1440 });
  });

  it('never scales up', () => {
    expect(fullHdSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
  });
});
