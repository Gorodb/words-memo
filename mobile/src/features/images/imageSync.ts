import { create } from 'zustand';
import { listRuleImageIds } from '../../db/repositories/rules';
import { api, imageHeaders, imageUrl } from '../sync/api';
import {
  deleteUnusedImageFiles,
  downloadImageFile,
  hasImageFile,
  readImageBase64,
} from './imageFiles';

/**
 * Rule image bytes between this phone and the server. Rules sync their image
 * lists like any other field; after each sync the phone uploads the files the
 * server lacks and downloads the ones it lacks itself. Failures are left for
 * the next sync (and an image on screen retries on its own).
 */

/** Ids per `/images/missing` request. */
const CHUNK = 500;

/** Bumped per id when its file appears, so images on screen re-check. */
export const useImageFiles = create<{ revisions: Record<string, number> }>(
  () => ({ revisions: {} }),
);

function fileArrived(id: string): void {
  useImageFiles.setState(s => ({
    revisions: { ...s.revisions, [id]: (s.revisions[id] ?? 0) + 1 },
  }));
}

/** Ids the server is known to have, for the token in `verifiedFor`. */
const verified = new Set<string>();
let verifiedFor: string | null = null;
const downloads = new Map<string, Promise<boolean>>();

/** Downloads one image (deduplicated). True when the file is there now. */
export function downloadImage(token: string, id: string): Promise<boolean> {
  let job = downloads.get(id);
  if (!job) {
    job = (async () => {
      if (await hasImageFile(id)) {
        return true;
      }
      const status = await downloadImageFile(
        id,
        imageUrl(id),
        imageHeaders(token),
      );
      if (status >= 200 && status < 300) {
        verified.add(id);
        fileArrived(id);
        return true;
      }
      return false;
    })()
      .catch(() => false)
      .finally(() => downloads.delete(id));
    downloads.set(id, job);
  }
  return job;
}

let running: Promise<void> | null = null;

/** Uploads what the server lacks, downloads what this phone lacks. */
export function syncRuleImages(token: string): Promise<void> {
  running ??= transfer(token).finally(() => {
    running = null;
  });
  return running;
}

async function transfer(token: string): Promise<void> {
  if (verifiedFor !== token) {
    verified.clear();
    verifiedFor = token;
  }
  const local: string[] = [];
  const absent: string[] = [];
  for (const id of await listRuleImageIds()) {
    ((await hasImageFile(id)) ? local : absent).push(id);
  }

  const unknown = local.filter(id => !verified.has(id));
  for (let i = 0; i < unknown.length; i += CHUNK) {
    const part = unknown.slice(i, i + CHUNK);
    const { missing } = await api.missingImages(token, part);
    const lacking = new Set(missing);
    for (const id of part) {
      if (lacking.has(id)) {
        const data = await readImageBase64(id);
        if (!data) {
          continue;
        }
        await api.uploadImage(token, id, data);
      }
      verified.add(id);
    }
  }

  for (const id of absent) {
    await downloadImage(token, id);
  }
}

/** Deletes local files no rule lists any more (on start, in the background). */
export async function cleanUpImageFiles(): Promise<void> {
  try {
    await deleteUnusedImageFiles(new Set(await listRuleImageIds()));
  } catch {
    // Not important: the next start tries again.
  }
}
