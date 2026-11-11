/**
 * Converts a picked, dropped or pasted image before upload: always JPEG,
 * scaled down to fit Full HD in its orientation (1920 × 1080 landscape,
 * 1080 × 1920 portrait) with the aspect ratio kept. Same rule as the app's
 * `mobile/src/features/images/imageSize.ts`; the server accepts only JPEG.
 */
import type { Size } from './zoom';

const LONG = 1920;
const SHORT = 1080;
/** The server's limit for one image file. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Hardly visible, but much smaller than the originals. */
export const JPEG_QUALITY = 0.8;

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
}

/** The size to store at: fits the Full HD box of its orientation, never scaled up. */
export function fullHdSize(size: Size): Size {
  const landscape = size.width >= size.height;
  const box = landscape ? { width: LONG, height: SHORT } : { width: SHORT, height: LONG };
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

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))),
      'image/jpeg',
      JPEG_QUALITY,
    ),
  );
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    // Applies the EXIF orientation of photos. A GIF gives its first frame.
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name || 'The file'} isn't an image this browser can open.`);
  }
  try {
    const size = fullHdSize({ width: bitmap.width, height: bitmap.height });
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not process the image');
    }
    // JPEG has no transparency: transparent parts become white, not black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const jpeg = await encodeJpeg(canvas);
    if (jpeg.size > MAX_IMAGE_BYTES) {
      throw new Error('The image is too large (over 8 MB).');
    }
    return { blob: jpeg, ...size };
  } finally {
    bitmap.close();
  }
}
