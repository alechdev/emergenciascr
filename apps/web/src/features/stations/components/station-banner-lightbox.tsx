import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, XIcon } from "@phosphor-icons/react";
import * as React from "react";

import { StationBannerImage } from "@/features/stations/components/station-banner-image";
import { cn } from "@/lib/utils";

interface StationBannerLightboxProps {
  src: string;
  alt: string;
  stationKey: string;
  displayName: string;
}

const MIN_SCALE = 1;
const MAX_SCALE = 2;
const DOUBLE_TAP_SCALE = 2;
const ZOOM_STEP = 0.25;
const SWIPE_DISMISS_THRESHOLD = 90;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface PanBounds {
  x: number;
  y: number;
}

const NO_PAN_BOUNDS: PanBounds = { x: 0, y: 0 };

/**
 * How far the zoomed image may travel on each axis before its edge leaves the
 * visible stage. The image keeps its fit size and scales around its center, so
 * the overflow is split evenly between both sides.
 */
function getPanBounds(
  image: HTMLImageElement | null,
  stage: HTMLDivElement | null,
  scale: number
): PanBounds {
  if (!image || !stage || scale <= MIN_SCALE) return NO_PAN_BOUNDS;

  const stageStyle = window.getComputedStyle(stage);
  const paddingX =
    (Number.parseFloat(stageStyle.paddingLeft) || 0) +
    (Number.parseFloat(stageStyle.paddingRight) || 0);
  const paddingY =
    (Number.parseFloat(stageStyle.paddingTop) || 0) +
    (Number.parseFloat(stageStyle.paddingBottom) || 0);

  return {
    x: Math.max(0, (image.offsetWidth * scale - (stage.clientWidth - paddingX)) / 2),
    y: Math.max(0, (image.offsetHeight * scale - (stage.clientHeight - paddingY)) / 2)
  };
}

function clampOffset(offset: PanBounds, bounds: PanBounds): PanBounds {
  return {
    x: clamp(offset.x, -bounds.x, bounds.x),
    y: clamp(offset.y, -bounds.y, bounds.y)
  };
}

export function StationBannerLightbox({
  src,
  alt,
  stationKey,
  displayName
}: StationBannerLightboxProps) {
  const [open, setOpen] = React.useState(false);
  const [scale, setScale] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [swipeY, setSwipeY] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const [chromeVisible, setChromeVisible] = React.useState(true);

  const pointersRef = React.useRef(new Map<number, { x: number; y: number }>());
  const pinchStartRef = React.useRef<{ dist: number; scale: number } | null>(null);
  const dragStartRef = React.useRef<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
    target: EventTarget | null;
  } | null>(null);
  const lastTapRef = React.useRef<number>(0);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const imageRef = React.useRef<HTMLImageElement | null>(null);

  const resetView = React.useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSwipeY(0);
    setIsDragging(false);
    setChromeVisible(true);
    pointersRef.current.clear();
    pinchStartRef.current = null;
    dragStartRef.current = null;
  }, []);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (!nextOpen) {
        resetView();
      }
    },
    [resetView]
  );

  const zoomTo = React.useCallback((nextScale: number) => {
    const clamped = clamp(nextScale, MIN_SCALE, MAX_SCALE);
    const bounds = getPanBounds(imageRef.current, stageRef.current, clamped);
    setScale(clamped);
    setOffset((current) => {
      const next = clampOffset(current, bounds);
      return next.x === current.x && next.y === current.y ? current : next;
    });
  }, []);

  React.useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomTo(scale + ZOOM_STEP);
      } else if (event.key === "-") {
        event.preventDefault();
        zoomTo(scale - ZOOM_STEP);
      } else if (event.key === "0") {
        event.preventDefault();
        zoomTo(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, scale, zoomTo]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const delta = -event.deltaY * 0.0025;
    zoomTo(scale + delta);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      pinchStartRef.current = {
        dist: Math.hypot(b.x - a.x, b.y - a.y),
        scale
      };
      dragStartRef.current = null;
      setIsDragging(true);
      return;
    }

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: event.clientX,
        y: event.clientY,
        offsetX: offset.x,
        offsetY: offset.y,
        moved: false,
        // Pointer capture retargets pointerup to the stage, so keep the element
        // the gesture actually started on to recognise taps on the image.
        target: event.target
      };
      setIsDragging(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [a, b] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (pinchStartRef.current.dist > 0) {
        zoomTo(pinchStartRef.current.scale * (dist / pinchStartRef.current.dist));
      }
      return;
    }

    const drag = dragStartRef.current;
    if (!drag) return;

    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }

    if (scale > 1) {
      const bounds = getPanBounds(imageRef.current, stageRef.current, scale);
      setOffset((current) => {
        const next = clampOffset({ x: drag.offsetX + dx, y: drag.offsetY + dy }, bounds);
        return next.x === current.x && next.y === current.y ? current : next;
      });
    } else if (event.pointerType !== "mouse") {
      // Apple Photos-style downward swipe to dismiss on touch when unzoomed.
      // Track every move so reversing the swipe cancels the dismissal.
      setSwipeY(Math.max(0, dy));
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const drag = dragStartRef.current;
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      dragStartRef.current = null;

      if (swipeY >= SWIPE_DISMISS_THRESHOLD) {
        handleOpenChange(false);
        return;
      }
      setSwipeY(0);

      // Handle tap / double-tap on the image itself.
      if (drag && !drag.moved && drag.target instanceof HTMLImageElement) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          lastTapRef.current = 0;
          zoomTo(scale > 1 ? 1 : DOUBLE_TAP_SCALE);
        } else {
          lastTapRef.current = now;
          setChromeVisible((visible) => !visible);
        }
      } else if (drag && !drag.moved && drag.target === event.currentTarget && scale <= 1) {
        // Clicking the dark backdrop outside the image dismisses the lightbox.
        handleOpenChange(false);
      }
    }
  };

  const backdropOpacity = Math.max(0.35, 1 - swipeY / 320);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={handleOpenChange}>
      <DialogPrimitive.Trigger
        aria-label={`Ver mapa de cobertura de Estación de Bomberos ${displayName} en pantalla completa`}
        className="group relative block h-full w-full cursor-zoom-in overflow-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <StationBannerImage
          src={src}
          alt={alt}
          className="h-full w-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.015] motion-reduce:transition-none"
        />
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          style={{ opacity: open ? backdropOpacity : undefined }}
          className="fixed inset-0 z-100 bg-black/90 backdrop-blur-xl transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
        />

        <DialogPrimitive.Viewport className="fixed inset-0 z-100 flex items-center justify-center overflow-hidden">
          <DialogPrimitive.Popup
            aria-label={`Mapa de cobertura de Estación de Bomberos ${displayName}`}
            className="relative flex h-full w-full flex-col items-center justify-center transition-[opacity,transform] duration-200 ease-out outline-none data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
            <DialogPrimitive.Title className="sr-only">
              Mapa de cobertura — Estación de Bomberos {displayName}
            </DialogPrimitive.Title>

            {/* Floating minimal Apple-style translucent top controls */}
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 p-4 transition-opacity duration-200 sm:p-5",
                chromeVisible ? "opacity-100" : "opacity-0"
              )}>
              <div className="pointer-events-auto inline-flex min-w-0 items-center gap-2 rounded-full border border-white/15 bg-black/50 px-3.5 py-1.5 text-white backdrop-blur-md">
                <span className="font-mono text-xs font-bold text-amber-400">{stationKey}</span>
                <span className="truncate text-xs font-medium text-white/95 sm:text-sm">
                  Estación {displayName}
                </span>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <div className="hidden items-center gap-0.5 rounded-full border border-white/15 bg-black/50 p-1 text-white backdrop-blur-md sm:inline-flex">
                  <button
                    type="button"
                    onClick={() => zoomTo(scale - ZOOM_STEP)}
                    disabled={scale <= MIN_SCALE}
                    aria-label="Alejar"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35">
                    <MagnifyingGlassMinusIcon className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomTo(1)}
                    aria-label="Restablecer zoom"
                    className="min-w-12 cursor-pointer rounded-full px-2 py-1 font-mono text-xs font-medium tabular-nums transition-colors hover:bg-white/15">
                    {Math.round(scale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomTo(scale + ZOOM_STEP)}
                    disabled={scale >= MAX_SCALE}
                    aria-label="Acercar"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35">
                    <MagnifyingGlassPlusIcon className="size-4" />
                  </button>
                </div>

                <DialogPrimitive.Close
                  aria-label="Cerrar vista completa"
                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none">
                  <XIcon
                    className="size-5"
                    weight="bold"
                  />
                </DialogPrimitive.Close>
              </div>
            </div>

            {/* Interactive zoom/pan/swipe stage */}
            <div
              ref={stageRef}
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={cn(
                "flex h-full w-full touch-none items-center justify-center p-3 select-none sm:p-8",
                scale > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
              )}>
              <img
                ref={imageRef}
                src={src}
                alt={alt}
                draggable={false}
                style={{
                  transform: `translate3d(${offset.x}px, ${offset.y + swipeY}px, 0) scale(${scale})`,
                  transition: isDragging ? "none" : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
                className="max-h-[86vh] max-w-full rounded-xl object-contain shadow-2xl ring-1 ring-white/10 will-change-transform"
              />
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
