import { Alert } from 'react-native';
import {
  launchCamera,
  launchImageLibrary,
  type ImagePickerResponse,
} from 'react-native-image-picker';
import ImageResizer from '@bam.tech/react-native-image-resizer';
import { unlink } from '@dr.pogodin/react-native-fs';
import type { RuleImage } from '../../domain/types';
import { createId } from '../../utils/id';
import { importImageFile } from './imageFiles';
import {
  fitsFullHd,
  fullHdBox,
  JPEG_QUALITY,
  type ImageSize,
} from './imageSize';

/** The originals: they're converted once, below (not twice). */
const PICK_OPTIONS = { mediaType: 'photo' } as const;

/**
 * Re-encodes any picked image (HEIC, PNG, GIF, WebP, JPEG) as JPEG, scaled
 * down to fit Full HD in its orientation. Returns the temporary file.
 */
async function toJpeg(
  uri: string,
  size: ImageSize,
): Promise<{ uri: string; width: number; height: number }> {
  const resize = (from: string, box: ImageSize) =>
    ImageResizer.createResizedImage(
      from,
      box.width,
      box.height,
      'JPEG',
      Math.round(JPEG_QUALITY * 100),
      0,
      undefined,
      false,
      { mode: 'contain', onlyScaleDown: true },
    );
  let result = await resize(uri, fullHdBox(size));
  // The picker's size can be before the EXIF rotation; the result's isn't.
  if (!fitsFullHd(result)) {
    const turned = await resize(result.uri, fullHdBox(result));
    await unlink(result.path).catch(() => {});
    result = turned;
  }
  return result;
}

/** Converts the picked files and copies them in under new ids. */
async function keep(response: ImagePickerResponse): Promise<RuleImage[]> {
  if (response.didCancel) {
    return [];
  }
  if (response.errorCode) {
    throw new Error(
      response.errorCode === 'camera_unavailable'
        ? 'This device has no camera.'
        : response.errorCode === 'permission'
        ? 'Allow access in the system settings to add images.'
        : response.errorMessage ?? 'Could not open the image.',
    );
  }
  const images: RuleImage[] = [];
  for (const asset of response.assets ?? []) {
    if (!asset.uri) {
      continue;
    }
    const jpeg = await toJpeg(asset.uri, {
      width: asset.width ?? 0,
      height: asset.height ?? 0,
    });
    const id = createId();
    try {
      await importImageFile(jpeg.uri, id);
    } finally {
      await unlink(jpeg.uri).catch(() => {});
    }
    images.push({ id, width: jpeg.width, height: jpeg.height });
  }
  return images;
}

/**
 * Asks "Take photo" or "Choose from gallery" and returns the new images
 * (already saved as local files), or [] when cancelled. Throws with a readable
 * message when the picker fails.
 */
export function pickImages(limit: number): Promise<RuleImage[]> {
  return new Promise((resolve, reject) => {
    const run = (launch: () => Promise<ImagePickerResponse>) =>
      launch().then(keep).then(resolve, reject);
    Alert.alert(
      'Add image',
      undefined,
      [
        {
          text: 'Take photo',
          onPress: () => run(() => launchCamera(PICK_OPTIONS)),
        },
        {
          text: 'Choose from gallery',
          onPress: () =>
            run(() =>
              launchImageLibrary({ ...PICK_OPTIONS, selectionLimit: limit }),
            ),
        },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve([]) },
      ],
      { cancelable: true, onDismiss: () => resolve([]) },
    );
  });
}
