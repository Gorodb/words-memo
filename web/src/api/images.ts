/**
 * Rule image files on the server (`/images/:id`). Not RTK Query: the bytes
 * would sit in the Redux store. Downloads need the bearer header, so an
 * <img> can't load them by URL; they're fetched here and shown through
 * object URLs, kept in memory per id (an id always names the same bytes)
 * until the account changes.
 */
import { API_URL } from '../config/api';
import { authActions } from '../store/authSlice';
import { store } from '../store';
import { libraryApi } from './api';
import { CLIENT_ID } from './clientId';

export class ImageRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Same headers as the RTK Query base query. */
async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const { token } = store.getState().auth;
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  headers.set('X-Client-Id', CLIENT_ID);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ImageRequestError(
      'No connection to the server. Check your internet connection.',
      0,
    );
  }
  if (response.ok) {
    return response;
  }
  const body = (await response.json().catch(() => null)) as {
    code?: string;
    message?: unknown;
  } | null;
  if (response.status === 401 && body?.code === 'UNAUTHORIZED') {
    store.dispatch(authActions.signedOut('You were signed out. Sign in again.'));
    store.dispatch(libraryApi.util.resetApiState());
  }
  const message = Array.isArray(body?.message)
    ? body.message.join('\n')
    : typeof body?.message === 'string'
    ? body.message
    : `Server error (${response.status})`;
  throw new ImageRequestError(message, response.status, body?.code);
}

/** A new image id (the server accepts `[A-Za-z0-9_-]{1,100}`). */
export function newImageId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : // No secure context (plain http on a LAN address in dev).
      Array.from(crypto.getRandomValues(new Uint8Array(16)), b =>
        b.toString(16).padStart(2, '0'),
      ).join('');
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Uploads an image file under `id`. Must finish before a rule that lists the
 * id is saved. The bytes are cached, so the image shows without a download.
 */
export async function uploadImage(id: string, blob: Blob): Promise<void> {
  await request(`/images/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: await base64(blob) }),
  });
  cacheImage(id, blob);
}

/** Object URLs of loaded images, and downloads in flight, by id. */
const urls = new Map<string, string>();
const loading = new Map<string, Promise<string>>();

export function cachedImageUrl(id: string): string | undefined {
  return urls.get(id);
}

export function cacheImage(id: string, blob: Blob): string {
  const existing = urls.get(id);
  if (existing) {
    return existing;
  }
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

/**
 * An object URL of the image. Rejects with an ImageRequestError, status 404
 * (IMAGE_NOT_FOUND) when the server doesn't have it yet (e.g. the phone that
 * attached it hasn't uploaded it). Failures aren't cached, so calling again
 * retries.
 */
export function loadImageUrl(id: string): Promise<string> {
  const url = urls.get(id);
  if (url) {
    return Promise.resolve(url);
  }
  let pending = loading.get(id);
  if (!pending) {
    const account = cachedFor;
    pending = request(`/images/${encodeURIComponent(id)}`)
      .then(response => response.blob())
      .then(blob => {
        // Signed out meanwhile: don't keep the previous account's image.
        if (account !== cachedFor) {
          throw new ImageRequestError('Signed out', 401);
        }
        return cacheImage(id, blob);
      })
      .finally(() => {
        if (loading.get(id) === pending) {
          loading.delete(id);
        }
      });
    loading.set(id, pending);
  }
  return pending;
}

/** Another account must not see this one's images. */
let cachedFor = store.getState().auth.token;
store.subscribe(() => {
  const { token } = store.getState().auth;
  if (token !== cachedFor) {
    cachedFor = token;
    urls.forEach(url => URL.revokeObjectURL(url));
    urls.clear();
    loading.clear();
  }
});
