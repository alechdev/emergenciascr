import { motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { cn } from "@/lib/utils";

export type SheetSnap = "peek" | "half" | "full";

const PEEK_BASE_PX = 168;
const HALF_RATIO = 0.52;
const FULL_RATIO = 0.88;

export function getMobileSheetHeight(snap: SheetSnap, viewportHeight: number): number {
  if (snap === "peek") return PEEK_BASE_PX;
  if (snap === "half") return Math.max(PEEK_BASE_PX + 120, Math.round(viewportHeight * HALF_RATIO));
  return Math.max(PEEK_BASE_PX + 240, Math.round(viewportHeight * FULL_RATIO));
}

function getTranslateY(
  snap: SheetSnap,
  viewportHeight: number,
  peekHeightPx: number,
  fullHeight: number
): number {
  if (snap === "full") return 0;
  if (snap === "half")
    return Math.max(0, fullHeight - getMobileSheetHeight("half", viewportHeight));
  return Math.max(0, fullHeight - peekHeightPx);
}

function nearestSnapFromY(
  y: number,
  velocityY: number,
  viewportHeight: number,
  peekHeightPx: number,
  fullHeight: number
): SheetSnap {
  const yFull = 0;
  const yHalf = getTranslateY("half", viewportHeight, peekHeightPx, fullHeight);
  const yPeek = getTranslateY("peek", viewportHeight, peekHeightPx, fullHeight);

  // Fast swipe overrides pure distance (negative velocityY = dragging UP toward full)
  if (velocityY < -0.4) {
    return y < (yPeek + yHalf) / 2 ? "full" : "half";
  }
  if (velocityY > 0.4) {
    return y > (yHalf + yFull) / 2 ? "peek" : "half";
  }

  const distFull = Math.abs(y - yFull);
  const distHalf = Math.abs(y - yHalf);
  const distPeek = Math.abs(y - yPeek);

  if (distPeek <= distHalf && distPeek <= distFull) return "peek";
  if (distHalf <= distFull) return "half";
  return "full";
}

const SNAP_LABELS: Record<SheetSnap, string> = {
  peek: "compacto",
  half: "medio",
  full: "expandido"
};

interface MobileBottomSheetProps {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  header: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
  className?: string;
  scrimClassName?: string;
  peekHeightPx?: number;
  /** When true (secondary/stacked drawers), slides in cleanly from below the bottom edge. */
  animateFromBottom?: boolean;
}

export function MobileBottomSheet({
  snap,
  onSnapChange,
  header,
  children,
  ariaLabel = "Resultados de incidentes",
  className,
  scrimClassName,
  peekHeightPx = PEEK_BASE_PX,
  animateFromBottom = false
}: MobileBottomSheetProps) {
  const reducedMotion = useReducedMotion();
  const [viewportHeight, setViewportHeight] = React.useState(844);
  const [dragY, setDragY] = React.useState<number | null>(null);
  const suppressHandleClickRef = React.useRef(false);
  const scrollBodyRef = React.useRef<HTMLDivElement | null>(null);

  const dragStateRef = React.useRef<{
    startY: number;
    startTranslateY: number;
    currentTranslateY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  } | null>(null);

  React.useEffect(() => {
    const update = () => {
      const nextHeight = Math.round(window.visualViewport?.height ?? window.innerHeight);
      setViewportHeight(nextHeight);
    };
    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);

  const fullHeight = getMobileSheetHeight("full", viewportHeight);
  const targetY = getTranslateY(snap, viewportHeight, peekHeightPx, fullHeight);
  const currentY = dragY ?? targetY;

  const beginDrag = (clientY: number) => {
    const now = performance.now();
    dragStateRef.current = {
      startY: clientY,
      startTranslateY: targetY,
      currentTranslateY: targetY,
      lastY: clientY,
      lastTime: now,
      velocityY: 0,
      moved: false
    };
  };

  const updateDrag = (clientY: number) => {
    const state = dragStateRef.current;
    if (!state) return;

    const deltaY = clientY - state.startY;
    if (Math.abs(deltaY) > 6) {
      state.moved = true;
    }

    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    state.velocityY = (clientY - state.lastY) / dt;
    state.lastY = clientY;
    state.lastTime = now;

    const maxY = getTranslateY("peek", viewportHeight, peekHeightPx, fullHeight) + 24;
    const minY = -16;
    const nextY = Math.min(maxY, Math.max(minY, state.startTranslateY + deltaY));
    state.currentTranslateY = nextY;
    setDragY(nextY);
  };

  const finishDrag = () => {
    const state = dragStateRef.current;
    if (!state) return;

    const finalY = state.currentTranslateY;
    const velocityY = state.velocityY;
    const didMove = state.moved;
    dragStateRef.current = null;
    setDragY(null);

    if (didMove) {
      suppressHandleClickRef.current = true;
      window.setTimeout(() => {
        suppressHandleClickRef.current = false;
      }, 100);
      onSnapChange(nearestSnapFromY(finalY, velocityY, viewportHeight, peekHeightPx, fullHeight));
    }
  };

  const handleHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isHandle = Boolean(target.closest("[data-sheet-handle]"));

    if (!isHandle && target.closest("input, button, select, a, [role='combobox']")) {
      return;
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic or already-released pointer IDs
    }
    beginDrag(event.clientY);
  };

  const handleHeaderPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    updateDrag(event.clientY);
  };

  const handleHeaderPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finishDrag();
  };

  // Scroll-linked dragging on the body:
  // - At peek/half: dragging anywhere on the body expands/collapses the sheet directly
  // - At full: dragging down when scrollTop === 0 hands off smoothly to collapsing the sheet
  const bodyTouchStartYRef = React.useRef<number | null>(null);
  const handleBodyTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, select, [role='combobox']")) {
      bodyTouchStartYRef.current = null;
      return;
    }
    bodyTouchStartYRef.current = event.touches[0]?.clientY ?? null;
  };

  const handleBodyTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const startY = bodyTouchStartYRef.current;
    const touchY = event.touches[0]?.clientY;
    if (startY == null || touchY == null) return;

    const deltaY = touchY - startY;
    const scrollTop = scrollBodyRef.current?.scrollTop ?? 0;

    if (!dragStateRef.current) {
      if (snap !== "full" && Math.abs(deltaY) > 6) {
        beginDrag(startY);
      } else if (snap === "full" && deltaY > 10 && scrollTop <= 0) {
        beginDrag(startY);
      } else {
        return;
      }
    }

    updateDrag(touchY);
  };

  const handleBodyTouchEnd = () => {
    bodyTouchStartYRef.current = null;
    if (dragStateRef.current) {
      finishDrag();
    }
  };

  const wheelCooldownRef = React.useRef(0);
  const handleBodyWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - wheelCooldownRef.current < 320) return;

    const scrollTop = scrollBodyRef.current?.scrollTop ?? 0;
    if (snap !== "full" && event.deltaY > 18) {
      wheelCooldownRef.current = now;
      onSnapChange(snap === "peek" ? "half" : "full");
    } else if (scrollTop <= 0 && event.deltaY < -18 && snap !== "peek") {
      wheelCooldownRef.current = now;
      onSnapChange(snap === "full" ? "half" : "peek");
    }
  };

  const cycleSnap = () => {
    if (suppressHandleClickRef.current) return;
    if (snap === "peek") onSnapChange("half");
    else if (snap === "half") onSnapChange("full");
    else onSnapChange("peek");
  };

  // Pure GPU-composited transform transition (zero layout/height thrashing)
  const transition =
    dragY !== null
      ? { duration: 0 }
      : reducedMotion
        ? { duration: 0.14 }
        : { type: "spring" as const, stiffness: 380, damping: 36, mass: 0.85 };

  return (
    <>
      {snap === "full" && (
        <button
          type="button"
          aria-label="Contraer panel"
          onClick={() => onSnapChange("half")}
          className={cn("fixed inset-0 z-25 bg-black/25 sm:hidden", scrimClassName)}
        />
      )}

      <motion.section
        aria-label={ariaLabel}
        initial={
          animateFromBottom
            ? reducedMotion
              ? { y: targetY, opacity: 0 }
              : { y: fullHeight }
            : false
        }
        animate={{ y: currentY, opacity: 1 }}
        exit={animateFromBottom ? (reducedMotion ? { opacity: 0 } : { y: fullHeight }) : undefined}
        transition={transition}
        style={{ height: fullHeight }}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-3xl border-t border-border/80 bg-card bg-linear-to-b from-white/[0.04] to-transparent shadow-(--shadow-tactile-surface) will-change-transform sm:hidden",
          className
        )}>
        {/* Draggable header area */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerEnd}
          onPointerCancel={handleHeaderPointerEnd}
          className="shrink-0 touch-none select-none">
          <button
            type="button"
            data-sheet-handle
            onClick={cycleSnap}
            aria-label={`${ariaLabel} en tamaño ${SNAP_LABELS[snap]}. Toca o arrastra para cambiar altura.`}
            className="flex w-full cursor-grab touch-none items-center justify-center pt-2.5 pb-2 active:cursor-grabbing">
            <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
          </button>

          <div className="px-4 pb-3">{header}</div>
        </div>

        {/* Scrollable body — drags sheet directly at peek/half, scrolls freely at full */}
        <div
          ref={scrollBodyRef}
          onTouchStart={handleBodyTouchStart}
          onTouchMove={handleBodyTouchMove}
          onTouchEnd={handleBodyTouchEnd}
          onWheel={handleBodyWheel}
          className={
            snap === "peek"
              ? "pointer-events-none min-h-0 flex-1 overflow-hidden opacity-0"
              : cn(
                  "min-h-0 flex-1 overscroll-contain border-t border-border/50 pb-[calc(6rem+env(safe-area-inset-bottom))]",
                  snap === "full" ? "overflow-y-auto" : "touch-none overflow-hidden"
                )
          }>
          {children}
        </div>
      </motion.section>
    </>
  );
}
