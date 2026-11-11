/**
 * Full-screen image viewer (lightbox) for a rule's images: wheel / pinch /
 * buttons / keys zoom, drag pans, double click toggles fit and 2×, arrows go
 * to the previous and next image. The math is in features/images/zoom.ts.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ImageOff,
  LoaderCircle,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import type { RuleImage } from '../domain/types';
import {
  FIT,
  fitRatio,
  isZoomed,
  MAX_SCALE,
  MIN_SCALE,
  panBy,
  toggleZoom,
  wheelFactor,
  zoomAt,
  ZOOM_STEP,
  zoomPercent,
  type Point,
  type Size,
  type ZoomState,
} from '../features/images/zoom';
import { useImageUrl } from './RuleImages';

export interface ImageViewerOptions {
  images: RuleImage[];
  /** The image to start with. */
  index: number;
}

/** A tap or click that moved less than this is not a drag. */
const DRAG_SLOP = 5;
const DOUBLE_TAP_MS = 300;

const sizeOf = (image: RuleImage | undefined): Size => ({
  width: image?.width ?? 0,
  height: image?.height ?? 0,
});

export function ImageViewer({
  options,
  close,
}: {
  options: ImageViewerOptions;
  close: () => void;
}) {
  const { images } = options;
  const count = images.length;
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(options.index, 0), Math.max(count - 1, 0)),
  );
  const image = images[index];
  const [load, retry] = useImageUrl(image?.id ?? '');
  const [natural, setNatural] = useState<Size>(() => sizeOf(image));
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<ZoomState>(FIT);
  /** Animate button / key / double click zooms, not drags and wheel steps. */
  const [animate, setAnimate] = useState(false);
  const [dragging, setDragging] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  // Latest values for the native listeners.
  const latest = useRef({ natural, view, zoom, index, close });
  latest.current = { natural, view, zoom, index, close };

  const ready = load.status === 'ready' && natural.width > 0 && view.width > 0;
  const zoomed = isZoomed(zoom);

  const go = (next: number) => {
    if (next < 0 || next >= count || next === latest.current.index) {
      return;
    }
    setIndex(next);
    setNatural(sizeOf(images[next]));
    setZoom(FIT);
  };

  /** Zooms by `factor` around a point relative to the stage center. */
  const zoomBy = (factor: number, at: Point = { x: 0, y: 0 }, animated = true) => {
    const { natural: n, view: v } = latest.current;
    if (n.width <= 0 || v.width <= 0) {
      return;
    }
    setAnimate(animated);
    setZoom(z => zoomAt(z, factor, at, n, v));
  };

  const fit = () => {
    setAnimate(true);
    setZoom(FIT);
  };

  /** Pointer position relative to the stage center. */
  const pointAt = (clientX: number, clientY: number): Point => {
    const rect = stage.current?.getBoundingClientRect();
    return rect
      ? { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 }
      : { x: 0, y: 0 };
  };

  // Stage size, kept current on resize.
  useEffect(() => {
    const el = stage.current;
    if (!el) {
      return;
    }
    const measure = () => setView({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A resize changes the fit size, so the pan limits change too.
  useEffect(() => {
    setZoom(z => panBy(z, 0, 0, natural, view));
  }, [natural, view]);

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = stage.current;
    if (!el) {
      return;
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), pointAt(e.clientX, e.clientY), false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // zoomBy and pointAt only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keys, focus and the page's scroll while open.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      // Only when this is the top-most dialog.
      const sheets = document.querySelectorAll('[data-sheet]');
      if (sheets[sheets.length - 1] !== root.current || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const actions: Record<string, () => void> = {
        Escape: () => latest.current.close(),
        '+': () => zoomBy(ZOOM_STEP),
        '=': () => zoomBy(ZOOM_STEP),
        '-': () => zoomBy(1 / ZOOM_STEP),
        _: () => zoomBy(1 / ZOOM_STEP),
        '0': fit,
        ArrowLeft: () => go(latest.current.index - 1),
        ArrowRight: () => go(latest.current.index + 1),
      };
      const action = actions[e.key];
      if (action) {
        e.preventDefault();
        e.stopPropagation();
        action();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.({ preventScroll: true });
    };
    // The handlers only read refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drag to pan, two fingers to pinch, taps to close or double tap to zoom.
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({
    moved: false,
    startX: 0,
    startY: 0,
    onImage: false,
    lastTap: 0,
    lastTapPoint: { x: 0, y: 0 },
    touch: false,
  });

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    g.touch = e.pointerType === 'touch';
    if (pointers.current.size === 1) {
      g.moved = false;
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.onImage = e.target === picture.current;
    } else {
      g.moved = true; // a pinch is never a tap
    }
    setAnimate(false);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(e.pointerId);
    if (!previous) {
      return;
    }
    const g = gesture.current;
    if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > DRAG_SLOP) {
      g.moved = true;
    }
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId);
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const { natural: n, view: v } = latest.current;
    if (n.width <= 0 || v.width <= 0) {
      return;
    }
    if (others.length === 0) {
      if (g.moved && isZoomed(latest.current.zoom)) {
        setDragging(true);
        setZoom(z => panBy(z, now.x - previous.x, now.y - previous.y, n, v));
      }
      return;
    }
    // Pinch: scale by the change of the finger distance around their midpoint.
    const other = others[0][1];
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(now.x - other.x, now.y - other.y);
    if (before > 0) {
      const mid = pointAt((now.x + other.x) / 2, (now.y + other.y) / 2);
      setZoom(z =>
        panBy(
          zoomAt(z, after / before, mid, n, v),
          (now.x - previous.x) / 2,
          (now.y - previous.y) / 2,
          n,
          v,
        ),
      );
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) {
      return;
    }
    if (pointers.current.size > 0) {
      return;
    }
    setDragging(false);
    const g = gesture.current;
    // Touch screens get no reliable dblclick: detect a double tap here.
    if (e.type === 'pointerup' && g.touch && !g.moved) {
      const at = { x: e.clientX, y: e.clientY };
      const quick = e.timeStamp - g.lastTap < DOUBLE_TAP_MS;
      const near = Math.hypot(at.x - g.lastTapPoint.x, at.y - g.lastTapPoint.y) < 30;
      if (quick && near) {
        g.lastTap = 0;
        toggleAt(e.clientX, e.clientY);
        g.moved = true; // not a click that closes
        return;
      }
      g.lastTap = e.timeStamp;
      g.lastTapPoint = at;
    }
  };

  const toggleAt = (clientX: number, clientY: number) => {
    const { natural: n, view: v } = latest.current;
    if (n.width <= 0 || v.width <= 0) {
      return;
    }
    setAnimate(true);
    setZoom(z => toggleZoom(z, pointAt(clientX, clientY), n, v));
  };

  const ratio = fitRatio(natural, view);
  const percent = ready ? zoomPercent(zoom, natural, view) : 100;

  return (
    <div
      ref={root}
      data-sheet
      role="dialog"
      aria-modal="true"
      aria-label={count > 1 ? `Image ${index + 1} of ${count}` : 'Image'}
      tabIndex={-1}
      className="animate-fade fixed inset-0 z-[60] flex flex-col bg-black/90 text-white outline-none select-none"
    >
      <div className="flex shrink-0 items-center gap-1 px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <span className="min-w-0 flex-1 pl-2 text-sm text-white/80 tabular-nums" aria-live="polite">
          {count > 1 ? `${index + 1} / ${count}` : null}
        </span>
        <ViewerButton
          icon={ZoomOut}
          label="Zoom out"
          disabled={!ready || zoom.scale <= MIN_SCALE}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        />
        <span className="w-14 text-center text-sm text-white/80 tabular-nums" aria-label="Zoom level">
          {percent}%
        </span>
        <ViewerButton
          icon={ZoomIn}
          label="Zoom in"
          disabled={!ready || zoom.scale >= MAX_SCALE}
          onClick={() => zoomBy(ZOOM_STEP)}
        />
        <ViewerButton icon={Maximize2} label="Fit to screen" disabled={!zoomed} onClick={fit} />
        <ViewerButton icon={X} label="Close" onClick={close} />
      </div>

      <div
        ref={stage}
        className={`relative min-h-0 flex-1 touch-none overflow-hidden ${
          zoomed ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={() => {
          const g = gesture.current;
          // A click beside the image closes, unless zoomed or after a drag.
          if (!g.moved && !g.onImage && !isZoomed(latest.current.zoom)) {
            close();
          }
        }}
        onDoubleClick={e => {
          if (!gesture.current.touch) {
            toggleAt(e.clientX, e.clientY);
          }
        }}
      >
        {load.status === 'ready' ? (
          <img
            key={image.id}
            ref={picture}
            src={load.url}
            alt={count > 1 ? `Image ${index + 1} of ${count}` : 'Image'}
            draggable={false}
            onLoad={e =>
              setNatural({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            style={{
              width: natural.width * ratio || undefined,
              height: natural.height * ratio || undefined,
              transform: `translate(-50%, -50%) translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
            }}
            className={`absolute top-1/2 left-1/2 max-w-none ${ready ? '' : 'invisible'} ${
              zoomed ? '' : 'cursor-zoom-in'
            } ${animate ? 'transition-transform duration-200 ease-out' : ''}`}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <Placeholder load={load} retry={retry} />
          </div>
        )}

        {count > 1 ? (
          <>
            <NavButton side="left" disabled={index === 0} onClick={() => go(index - 1)} />
            <NavButton side="right" disabled={index === count - 1} onClick={() => go(index + 1)} />
          </>
        ) : null}
      </div>
    </div>
  );
}

function Placeholder({ load, retry }: { load: ReturnType<typeof useImageUrl>[0]; retry: () => void }) {
  if (load.status === 'loading' || load.status === 'ready') {
    return <LoaderCircle size={36} className="animate-spin text-white/70" aria-label="Loading" />;
  }
  return (
    // Clicks here shouldn't close the viewer.
    <div
      className="flex max-w-sm flex-col items-center gap-3 text-center text-white/80"
      onPointerDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      {load.status === 'missing' ? <ImageOff size={40} /> : <CircleAlert size={40} />}
      <p>
        {load.status === 'missing'
          ? "This image isn't on the server yet. The device that added it uploads it when it syncs."
          : load.message}
      </p>
      <button
        type="button"
        onClick={retry}
        className="rounded-xl bg-white/15 px-4 py-2 text-sm font-medium hover:bg-white/25"
      >
        Try again
      </button>
    </div>
  );
}

function ViewerButton({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-full p-2 text-white/85 transition hover:bg-white/15 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <Icon size={22} />
    </button>
  );
}

function NavButton({
  side,
  disabled,
  onClick,
}: {
  side: 'left' | 'right';
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={side === 'left' ? 'Previous image' : 'Next image'}
      title={side === 'left' ? 'Previous image' : 'Next image'}
      disabled={disabled}
      // Not a pan or a click on the backdrop.
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        onClick();
      }}
      className={`absolute top-1/2 ${
        side === 'left' ? 'left-2 sm:left-4' : 'right-2 sm:right-4'
      } -translate-y-1/2 rounded-full bg-black/45 p-2.5 text-white transition hover:bg-black/70 disabled:invisible`}
    >
      <Icon size={26} />
    </button>
  );
}
