/**
 * Pure checks of uploaded image bytes (no Nest/TypeORM imports, so they can
 * be unit tested with plain `node --test`).
 */
import { IMAGE_ID } from '../sync/protocol.ts';

/** Decoded size limit of one image. The apps resize before uploading. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export class ImageDataError extends Error {}

/**
 * The type from the file's first bytes; the client's claim isn't trusted.
 * The upload check accepts only JPEG (see parseImageUpload).
 */
export function sniffImageType(data: Uint8Array): string | null {
  const starts = (...bytes: number[]) => bytes.every((b, i) => data[i] === b);
  if (starts(0xff, 0xd8, 0xff)) {
    return 'image/jpeg';
  }
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return 'image/png';
  }
  if (starts(0x47, 0x49, 0x46, 0x38)) {
    return 'image/gif';
  }
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    String.fromCharCode(...data.subarray(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function checkImageId(id: unknown): string {
  if (typeof id !== 'string' || !IMAGE_ID.test(id)) {
    throw new ImageDataError('Bad image id');
  }
  return id;
}

/** `{data: base64}` → bytes and their type, or ImageDataError. */
export function parseImageUpload(body: unknown): { data: Buffer; mime: string } {
  const value =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>).data
      : undefined;
  if (typeof value !== 'string' || value === '') {
    throw new ImageDataError('Expected {data: <base64>}');
  }
  if (value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4) {
    throw new ImageDataError('The image is too large');
  }
  const data = Buffer.from(value, 'base64');
  // The apps convert every image to JPEG (at most Full HD) before upload.
  const mime = sniffImageType(data);
  if (mime !== 'image/jpeg') {
    throw new ImageDataError('Only JPEG images are accepted; convert the image first');
  }
  if (data.length > MAX_IMAGE_BYTES) {
    throw new ImageDataError('The image is too large');
  }
  return { data, mime };
}
