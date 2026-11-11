/**
 * Size rule for rule images (the website's `web/src/features/images/prepare.ts`
 * has the same one): at most Full HD, 1920 × 1080 for landscape images and
 * 1080 × 1920 for portrait ones, keeping the aspect ratio and never scaling
 * up. Every image is stored as JPEG at JPEG_QUALITY.
 */
export interface ImageSize {
  width: number;
  height: number;
}

const LONG = 1920;
const SHORT = 1080;

/** JPEG quality 0–1: hardly visible, but much smaller than the originals. */
export const JPEG_QUALITY = 0.8;

/** The Full HD box in the image's orientation. */
export function fullHdBox(size: ImageSize): ImageSize {
  return size.width >= size.height
    ? { width: LONG, height: SHORT }
    : { width: SHORT, height: LONG };
}

/** The size to store `size` at (unchanged when it already fits). */
export function fitFullHd(size: ImageSize): ImageSize {
  const box = fullHdBox(size);
  const ratio = Math.min(
    1,
    box.width / Math.max(size.width, 1),
    box.height / Math.max(size.height, 1),
  );
  return {
    width: Math.max(1, Math.round(size.width * ratio)),
    height: Math.max(1, Math.round(size.height * ratio)),
  };
}

/** Whether `size` is within Full HD in its own orientation (1 px rounding allowed). */
export function fitsFullHd(size: ImageSize): boolean {
  const box = fullHdBox(size);
  return size.width <= box.width + 1 && size.height <= box.height + 1;
}
