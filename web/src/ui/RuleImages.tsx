/** Rule image thumbnails, and the hook that loads an image from the server. */
import { useCallback, useEffect, useState } from 'react';
import { CircleAlert, ImageOff, LoaderCircle, RotateCw } from 'lucide-react';
import {
  cachedImageUrl,
  ImageRequestError,
  loadImageUrl,
} from '../api/images';
import type { RuleImage } from '../domain/types';

export type ImageLoad =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  /** Not on the server (yet): the device that added it hasn't uploaded it. */
  | { status: 'missing' }
  | { status: 'error'; message: string };

/** Loads the image `id` (once per id for the whole site); `retry` tries again. */
export function useImageUrl(id: string): [ImageLoad, () => void] {
  const initial = (): ImageLoad => {
    const url = cachedImageUrl(id);
    return url ? { status: 'ready', url } : { status: 'loading' };
  };
  const [state, setState] = useState<{ id: string; load: ImageLoad }>(() => ({
    id,
    load: initial(),
  }));
  const [attempt, setAttempt] = useState(0);
  // A new id starts over (the same component can show another image).
  const current = state.id === id ? state.load : initial();

  useEffect(() => {
    let cancelled = false;
    const cached = cachedImageUrl(id);
    if (cached) {
      setState({ id, load: { status: 'ready', url: cached } });
      return;
    }
    setState({ id, load: { status: 'loading' } });
    loadImageUrl(id).then(
      url => !cancelled && setState({ id, load: { status: 'ready', url } }),
      (e: unknown) => {
        if (cancelled) {
          return;
        }
        const missing = e instanceof ImageRequestError && e.status === 404;
        setState({
          id,
          load: missing
            ? { status: 'missing' }
            : { status: 'error', message: e instanceof Error ? e.message : String(e) },
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  const retry = useCallback(() => setAttempt(a => a + 1), []);
  return [current, retry];
}

const tileClass =
  'relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2';

/**
 * A square thumbnail of a server image (`id`) or of a local one (`src`, e.g.
 * while it uploads). Clicking opens it; a missing or failed one retries.
 */
export function ImageThumb({
  id,
  src,
  label,
  onOpen,
}: {
  id?: string;
  src?: string;
  label: string;
  onOpen?: () => void;
}) {
  if (src) {
    return <ThumbView load={{ status: 'ready', url: src }} label={label} onOpen={onOpen} />;
  }
  return <RemoteThumb id={id!} label={label} onOpen={onOpen} />;
}

function RemoteThumb({ id, label, onOpen }: { id: string; label: string; onOpen?: () => void }) {
  const [load, retry] = useImageUrl(id);
  return <ThumbView load={load} label={label} onOpen={onOpen} retry={retry} />;
}

function ThumbView({
  load,
  label,
  onOpen,
  retry,
}: {
  load: ImageLoad;
  label: string;
  onOpen?: () => void;
  retry?: () => void;
}) {
  if (load.status === 'ready') {
    const image = (
      <img
        src={load.url}
        alt={label}
        draggable={false}
        className="size-full object-cover"
      />
    );
    return onOpen ? (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${label}`}
        className={`${tileClass} cursor-zoom-in transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none`}
      >
        {image}
      </button>
    ) : (
      <div className={tileClass}>{image}</div>
    );
  }
  if (load.status === 'loading') {
    return (
      <div className={`${tileClass} text-muted`} aria-label={`Loading ${label}`} role="img">
        <LoaderCircle size={22} className="animate-spin" />
      </div>
    );
  }
  const text =
    load.status === 'missing'
      ? 'Not uploaded yet. Click to try again.'
      : `${load.message} Click to try again.`;
  return (
    <button
      type="button"
      onClick={retry}
      title={text}
      aria-label={`${label}: ${text}`}
      className={`${tileClass} flex-col gap-1 p-1 text-muted hover:text-fg`}
    >
      {load.status === 'missing' ? <ImageOff size={22} /> : <CircleAlert size={22} />}
      <RotateCw size={14} />
    </button>
  );
}

/** A rule's images below its text; clicking one opens it in the viewer. */
export function ImageGrid({
  images,
  onOpen,
}: {
  images: RuleImage[];
  onOpen: (index: number) => void;
}) {
  if (images.length === 0) {
    return null;
  }
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {images.map((image, i) => (
        <ImageThumb
          key={image.id}
          id={image.id}
          label={`Image ${i + 1} of ${images.length}`}
          onOpen={() => onOpen(i)}
        />
      ))}
    </div>
  );
}
