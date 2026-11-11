import {
  copyFile,
  DocumentDirectoryPath,
  downloadFile,
  exists,
  mkdir,
  moveFile,
  readDir,
  readFile,
  unlink,
  writeFile,
} from '@dr.pogodin/react-native-fs';

/**
 * Local files of rule images: `<documents>/rule-images/<id>`. An id always
 * names the same bytes (a changed image gets a new id), so files are never
 * rewritten and the Image cache can't show a stale picture. No extension: the
 * image decoders read the type from the bytes (JPEG, PNG, GIF or WebP).
 */
export const IMAGE_DIR = `${DocumentDirectoryPath}/rule-images`;

export const imagePath = (id: string) => `${IMAGE_DIR}/${id}`;
export const imageUri = (id: string) => `file://${imagePath(id)}`;

let dirReady: Promise<void> | null = null;
function ensureDir(): Promise<void> {
  dirReady ??= mkdir(IMAGE_DIR).catch(e => {
    dirReady = null;
    throw e;
  });
  return dirReady;
}

export function hasImageFile(id: string): Promise<boolean> {
  return exists(imagePath(id));
}

/** Copies a picked file (a `file://` uri or a path) in as image `id`. */
export async function importImageFile(source: string, id: string): Promise<void> {
  await ensureDir();
  await copyFile(decodeURI(source.replace(/^file:\/\//, '')), imagePath(id));
}

export async function writeImageBase64(id: string, data: string): Promise<void> {
  await ensureDir();
  await writeFile(imagePath(id), data, 'base64');
}

/** The file as base64, or null when this phone doesn't have it (yet). */
export async function readImageBase64(id: string): Promise<string | null> {
  return (await hasImageFile(id)) ? readFile(imagePath(id), 'base64') : null;
}

/**
 * Downloads into a temporary file first, so a broken download never leaves a
 * partial image under the real name. Returns the HTTP status.
 */
export async function downloadImageFile(
  id: string,
  url: string,
  headers: Record<string, string>,
): Promise<number> {
  await ensureDir();
  const temp = `${imagePath(id)}.part`;
  try {
    const { statusCode } = await downloadFile({
      fromUrl: url,
      toFile: temp,
      headers,
    }).promise;
    if (statusCode >= 200 && statusCode < 300) {
      await moveFile(temp, imagePath(id));
    }
    return statusCode;
  } finally {
    if (await exists(temp)) {
      await unlink(temp).catch(() => {});
    }
  }
}

/** Grace before an unlisted file is deleted: it may sit in an open, unsaved form. */
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes files no rule lists any more (deleted rules, removed images,
 * forms that were cancelled), once they're a day old.
 */
export async function deleteUnusedImageFiles(
  used: ReadonlySet<string>,
  now = Date.now(),
): Promise<number> {
  if (!(await exists(IMAGE_DIR))) {
    return 0;
  }
  let deleted = 0;
  for (const file of await readDir(IMAGE_DIR)) {
    const old = now - (file.mtime?.getTime() ?? 0) > ORPHAN_AGE_MS;
    if (file.isFile() && !used.has(file.name) && old) {
      await unlink(file.path).catch(() => {});
      deleted++;
    }
  }
  return deleted;
}
