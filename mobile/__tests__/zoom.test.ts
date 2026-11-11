import {
  clampOffset,
  fitSize,
  zoomOffset,
} from '../src/features/images/zoom';
import { fitFullHd, fitsFullHd } from '../src/features/images/imageSize';

const viewer = { width: 400, height: 800 };

describe('image viewer zoom math', () => {
  test('fits the image inside the viewer', () => {
    expect(fitSize(viewer, { width: 2000, height: 1000 })).toEqual({
      width: 400,
      height: 200,
    });
    expect(fitSize(viewer, { width: 100, height: 400 })).toEqual({
      width: 200,
      height: 800,
    });
    // Unknown size: the viewer.
    expect(fitSize(viewer, { width: 0, height: 0 })).toEqual(viewer);
  });

  test('the point under the fingers stays under them', () => {
    const focal = { x: 100, y: -50 };
    const offset = zoomOffset({ x: 0, y: 0 }, 1, 2, focal, focal);
    // Image point at focal (100, -50) at scale 1 → at 2x it's at offset + 2 * point.
    expect(offset).toEqual({ x: -100, y: 50 });
    expect(offset.x + 100 * 2).toBe(100);
  });

  test('moving fingers while pinching pans', () => {
    const offset = zoomOffset(
      { x: 0, y: 0 },
      2,
      2,
      { x: 0, y: 0 },
      { x: 30, y: 40 },
    );
    expect(offset).toEqual({ x: 30, y: 40 });
  });

  test('keeps the zoomed image over the viewer and centers small sides', () => {
    const fitted = { width: 400, height: 200 };
    // 2x: 800 × 400 → may move ±200 horizontally, not vertically (400 < 800).
    expect(clampOffset({ x: 500, y: 300 }, 2, fitted, viewer)).toEqual({
      x: 200,
      y: 0,
    });
    expect(clampOffset({ x: -50, y: 0 }, 2, fitted, viewer)).toEqual({
      x: -50,
      y: 0,
    });
    expect(clampOffset({ x: 10, y: 10 }, 1, fitted, viewer)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe('Full HD size rule', () => {
  test('landscape fits 1920 × 1080, keeping the ratio', () => {
    expect(fitFullHd({ width: 4000, height: 3000 })).toEqual({
      width: 1440,
      height: 1080,
    });
    expect(fitFullHd({ width: 4000, height: 1000 })).toEqual({
      width: 1920,
      height: 480,
    });
  });

  test('portrait fits 1080 × 1920', () => {
    expect(fitFullHd({ width: 3000, height: 4000 })).toEqual({
      width: 1080,
      height: 1440,
    });
  });

  test('small images keep their size', () => {
    expect(fitFullHd({ width: 800, height: 600 })).toEqual({
      width: 800,
      height: 600,
    });
    expect(fitsFullHd({ width: 1920, height: 1080 })).toBe(true);
    expect(fitsFullHd({ width: 1920, height: 1440 })).toBe(false);
  });
});
