/**
 * Image attachments of a form (a rule's images): picked, dropped or pasted
 * files are shrunk, uploaded at once (the server must have them before the
 * rule that lists them is saved) and shown as thumbnails with a remove
 * button. Save waits until every image is uploaded.
 */
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { CircleAlert, LoaderCircle, RotateCw, X } from 'lucide-react';
import { cacheImage, newImageId, uploadImage } from '../api/images';
import { MAX_RULE_IMAGES } from '../domain/rules';
import type { RuleImage } from '../domain/types';
import { isImageFile, prepareImage, type PreparedImage } from '../features/images/prepare';
import { errorText, showImageViewer } from './dialogs';
import { ImageThumb } from './RuleImages';

interface Attachment extends RuleImage {
  key: number;
  status: 'ready' | 'uploading' | 'failed';
  /** Object URL of a file added here (shown while it uploads). */
  local?: string;
  /** Kept to retry a failed upload. */
  file?: File;
  prepared?: PreparedImage;
  error?: string;
}

export interface ImageAttachmentsState {
  items: Attachment[];
  /** The uploaded images, in order: what the form saves. */
  images: RuleImage[];
  /** No upload in flight or failed: the form may be saved. */
  settled: boolean;
  notice: string | null;
  dragging: boolean;
  fileInput: React.RefObject<HTMLInputElement | null>;
  add: (files: File[]) => void;
  remove: (key: number) => void;
  retry: (key: number) => void;
  /** Drop and paste on the whole form. */
  dropHandlers: {
    onDragEnter: (e: DragEvent<HTMLElement>) => void;
    onDragOver: (e: DragEvent<HTMLElement>) => void;
    onDragLeave: (e: DragEvent<HTMLElement>) => void;
    onDrop: (e: DragEvent<HTMLElement>) => void;
    onPaste: (e: ClipboardEvent<HTMLElement>) => void;
  };
}

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export function useImageAttachments(initial: RuleImage[] = []): ImageAttachmentsState {
  const nextKey = useRef(0);
  const [items, setItems] = useState<Attachment[]>(() =>
    initial.map(image => ({ ...image, key: nextKey.current++, status: 'ready' })),
  );
  const count = useRef(items.length);
  count.current = items.length;
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const update = (key: number, patch: Partial<Attachment>) =>
    setItems(list => list.map(x => (x.key === key ? { ...x, ...patch } : x)));

  const upload = async (item: Pick<Attachment, 'key' | 'id' | 'file' | 'prepared'>) => {
    update(item.key, { status: 'uploading', error: undefined });
    try {
      const prepared = item.prepared ?? (await prepareImage(item.file!));
      update(item.key, {
        prepared,
        width: prepared.width,
        height: prepared.height,
        local: cacheImage(item.id, prepared.blob),
      });
      await uploadImage(item.id, prepared.blob);
      update(item.key, { status: 'ready' });
    } catch (e) {
      update(item.key, { status: 'failed', error: errorText(e) });
    }
  };

  const add = (files: File[]) => {
    const images = files.filter(isImageFile);
    const room = MAX_RULE_IMAGES - count.current;
    setNotice(
      images.length < files.length
        ? 'Only image files can be attached.'
        : images.length > room
        ? `A rule can have up to ${MAX_RULE_IMAGES} images.`
        : null,
    );
    const added: Attachment[] = images.slice(0, Math.max(0, room)).map(file => ({
      key: nextKey.current++,
      id: newImageId(),
      width: 0,
      height: 0,
      status: 'uploading',
      file,
    }));
    if (added.length === 0) {
      return;
    }
    count.current += added.length;
    setItems(list => [...list, ...added]);
    added.forEach(item => void upload(item));
  };

  const remove = (key: number) => {
    setNotice(null);
    setItems(list => list.filter(x => x.key !== key));
  };

  const retry = (key: number) => {
    const item = items.find(x => x.key === key);
    if (item) {
      void upload(item);
    }
  };

  return {
    items,
    images: items
      .filter(x => x.status === 'ready')
      .map(({ id, width, height }) => ({ id, width, height })),
    settled: items.every(x => x.status === 'ready'),
    notice,
    dragging,
    fileInput,
    add,
    remove,
    retry,
    dropHandlers: {
      onDragEnter: e => {
        if (hasFiles(e)) {
          e.preventDefault();
          setDragging(true);
        }
      },
      onDragOver: e => {
        if (hasFiles(e)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      },
      onDragLeave: e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      },
      onDrop: e => {
        if (hasFiles(e)) {
          e.preventDefault();
          setDragging(false);
          add([...e.dataTransfer.files]);
        }
      },
      onPaste: e => {
        // Text (even with a picture of it, as office apps copy) pastes as text.
        const files = [...e.clipboardData.files].filter(isImageFile);
        if (files.length > 0 && !e.clipboardData.types.includes('text/plain')) {
          e.preventDefault();
          add(files);
        }
      },
    },
  };
}

/** Thumbnails with remove buttons, upload state and errors. */
export function ImageAttachments({ attachments }: { attachments: ImageAttachmentsState }) {
  const { items, images, notice } = attachments;
  const uploading = items.filter(x => x.status === 'uploading').length;
  const failed = items.some(x => x.status === 'failed');
  if (items.length === 0 && !notice) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      {items.length > 0 ? (
        <>
          <span className="text-sm font-medium text-muted">
            Images ({items.length}/{MAX_RULE_IMAGES})
          </span>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {items.map((item, i) => {
              const label = `Image ${i + 1}`;
              const opened = images.findIndex(x => x.id === item.id);
              return (
                <div key={item.key} className="relative">
                  {item.status === 'ready' || item.local ? (
                    <ImageThumb
                      id={item.id}
                      src={item.local}
                      label={label}
                      onOpen={
                        item.status === 'ready'
                          ? () => showImageViewer({ images, index: opened })
                          : undefined
                      }
                    />
                  ) : (
                    <div className="flex aspect-square items-center justify-center rounded-xl border border-line bg-surface-2" />
                  )}
                  {item.status === 'uploading' ? (
                    <div
                      className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/35 text-white"
                      role="status"
                      aria-label={`Uploading ${label.toLowerCase()}`}
                    >
                      <LoaderCircle size={22} className="animate-spin" />
                    </div>
                  ) : null}
                  {item.status === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => attachments.retry(item.key)}
                      title={`${item.error ?? 'Upload failed'} Click to try again.`}
                      aria-label={`${label} did not upload: ${item.error ?? ''} Try again`}
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-danger bg-black/45 text-white"
                    >
                      <CircleAlert size={20} />
                      <RotateCw size={14} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => attachments.remove(item.key)}
                    aria-label={`Remove ${label.toLowerCase()}`}
                    title="Remove"
                    className="absolute -top-1.5 -right-1.5 rounded-full border border-line bg-surface p-0.5 text-muted shadow hover:text-danger"
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
      {uploading > 0 ? (
        <p className="text-xs text-muted" role="status">
          Uploading {uploading === 1 ? 'an image' : `${uploading} images`}…
        </p>
      ) : null}
      {failed ? (
        <p className="text-sm text-danger" role="alert">
          {items.find(x => x.status === 'failed')?.error} Try again or remove the image.
        </p>
      ) : null}
      {notice ? <p className="text-sm text-warning">{notice}</p> : null}
    </div>
  );
}
