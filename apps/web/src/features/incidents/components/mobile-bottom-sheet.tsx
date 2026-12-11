import { motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { cn } from "@/lib/utils";

export type SheetSnap = "peek" | "half" | "full";

const PEEK_BASE_PX = 180;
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
  onDragYChange?: (y: number | null) => void;
  externalDragY?: number | null;
  header: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
  className?: string;
  peekHeightPx?: number;
  /** Measure the header height so peek always clears the full header + floating tab bar (e.g. 1–3 line titles). */
  autoPeekFromHeader?: boolean;
  onPeekHeightChange?: (heightPx: number) => void;
  /** When true (secondary/stacked drawers), slides in cleanly from below the bottom edge. */
  animateFromBottom?: boolean;
}

export function MobileBottomSheet({
  snap,
  onSnapChange,
  onDragYChange,
  externalDragY = null,
  header,
  children,
  ariaLabel = "Resultados de incidentes",
  className,
  peekHeightPx = PEEK_BASE_PX,
  autoPeekFromHeader = false,
  onPeekHeightChange,
  animateFromBottom = false
}: MobileBottomSheetProps) {
  const reducedMotion = useReducedMotion();
  const [viewportHeight, setViewportHeight] = React.useState(844);
  const [measuredPeekHeight, setMeasuredPeekHeight] = React.useState<number | null>(null);
  const [dragY, setDragY] = React.useState<number | null>(null);
  const suppressHeaderClickRef = React.useRef(false);
  const headerRef = React.useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = React.useRef<HTMLDivElement | null>(null);

  const dragStateRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    currentTranslateY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
    capturing: boolean;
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

  React.useEffect(() => {
    if (!autoPeekFromHeader) {
      setMeasuredPeekHeight(null);
      return;
    }
    const headerEl = headerRef.current;
    if (!headerEl) return;

    const updatePeek = () => {
      // Reserve 76px below headerRef (72px floating MobileTabBar + 4px breathing room)
      const nextPeek = Math.max(
        peekHeightPx,
        Math.ceil(headerEl.getBoundingClientRect().height) + 76
      );
      setMeasuredPeekHeight(nextPeek);
      onPeekHeightChange?.(nextPeek);
    };

    updatePeek();
    const observer = new ResizeObserver(updatePeek);
    observer.observe(headerEl);
    return () => observer.disconnect();
  }, [autoPeekFromHeader, peekHeightPx, onPeekHeightChange]);

  const effectivePeekHeightPx =
    autoPeekFromHeader && measuredPeekHeight !== null ? measuredPeekHeight : peekHeightPx;

  const fullHeight = getMobileSheetHeight("full", viewportHeight);
  const yPeek = getTranslateY("peek", viewportHeight, effectivePeekHeightPx, fullHeight);
  const targetY = getTranslateY(snap, viewportHeight, effectivePeekHeightPx, fullHeight);
  const effectiveDragY = dragY ?? externalDragY;
  const currentY = effectiveDragY ?? targetY;

  const latestRef = React.useRef({
    snap,
    targetY,
    yPeek,
    viewportHeight,
    peekHeightPx: effectivePeekHeightPx,
    fullHeight,
    onSnapChange,
    onDragYChange
  });
  latestRef.current = {
    snap,
    targetY,
    yPeek,
    viewportHeight,
    peekHeightPx: effectivePeekHeightPx,
    fullHeight,
    onSnapChange,
    onDragYChange
  };

  React.useEffect(() => {
    return () => {
      onDragYChange?.(null);
    };
  }, [onDragYChange]);

  const beginHeaderDrag = (pointerId: number, clientX: number, clientY: number) => {
    const now = performance.now();
    dragStateRef.current = {
      pointerId,
      startX: clientX,
      startY: clientY,
      currentTranslateY: targetY,
      lastY: clientY,
      lastTime: now,
      velocityY: 0,
      moved: false,
      capturing: false
    };
  };

  const finishHeaderDrag = () => {
    const state = dragStateRef.current;
    if (!state) return;

    const finalY = state.currentTranslateY;
    const velocityY = state.velocityY;
    const didMove = state.moved;
    dragStateRef.current = null;
    setDragY(null);
    onDragYChange?.(null);

    if (didMove) {
      suppressHeaderClickRef.current = true;
      window.setTimeout(() => {
        suppressHeaderClickRef.current = false;
      }, 120);

      const active = document.activeElement as HTMLElement | null;
      if (active && headerRef.current?.contains(active)) {
        active.blur();
      }

      const scrollTop = scrollBodyRef.current?.scrollTop ?? 0;
      if (finalY <= 0 && scrollTop > 0) {
        onSnapChange("full");
      } else {
        onSnapChange(
          nearestSnapFromY(finalY, velocityY, viewportHeight, effectivePeekHeightPx, fullHeight)
        );
      }
    }
  };

  const handleHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    beginHeaderDrag(event.pointerId, event.clientX, event.clientY);
  };

  const handleHeaderPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const stepY = event.clientY - state.lastY;

    if (!state.capturing) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;

      // Let horizontal gestures (e.g. scrolling filter chips or text selection) pass through untouched
      if (Math.abs(dx) > Math.abs(dy)) {
        dragStateRef.current = null;
        return;
      }

      state.capturing = true;
      state.moved = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic or already-released pointer IDs
      }

      const active = document.activeElement as HTMLElement | null;
      if (active && headerRef.current?.contains(active)) {
        active.blur();
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    state.velocityY = stepY / dt;
    state.lastY = event.clientY;
    state.lastTime = now;

    const scrollEl = scrollBodyRef.current;
    if (stepY < 0) {
      const upward = -stepY;
      const moveSheet = Math.min(state.currentTranslateY, upward);
      state.currentTranslateY -= moveSheet;
      const leftoverScroll = upward - moveSheet;
      if (leftoverScroll > 0 && scrollEl) {
        scrollEl.scrollTop += leftoverScroll;
      }
    } else if (stepY > 0) {
      const downward = stepY;
      const scrollBack = scrollEl ? Math.min(scrollEl.scrollTop, downward) : 0;
      if (scrollBack > 0 && scrollEl) {
        scrollEl.scrollTop -= scrollBack;
      }
      const moveSheetDown = downward - scrollBack;
      if (moveSheetDown > 0) {
        state.currentTranslateY = Math.min(yPeek, state.currentTranslateY + moveSheetDown);
      }
    }

    setDragY(state.currentTranslateY);
    onDragYChange?.(state.currentTranslateY);
  };

  const handleHeaderPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finishHeaderDrag();
  };

  // Continuous scroll-linked dragging on the body (non-passive touch listeners):
  // - At peek/half: dragging up glides the sheet to full (y = 0) and seamlessly continues scrolling the body without lifting your finger
  // - At full: native scrolling works normally; dragging down once scrollTop === 0 seamlessly hands off to collapsing the sheet
  React.useEffect(() => {
    const el = scrollBodyRef.current;
    if (!el) return;

    let touchStartX: number | null = null;
    let touchStartY: number | null = null;
    let lastTouchY: number | null = null;
    let lastTime = 0;
    let velocityY = 0;
    let sheetY = 0;
    let mode: "idle" | "sheet" | "native" = "idle";

    const handleTouchStart = (event: TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, select, [role='combobox']")) {
        touchStartY = null;
        mode = "idle";
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;

      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      lastTouchY = touch.clientY;
      lastTime = performance.now();
      velocityY = 0;
      sheetY = latestRef.current.targetY;
      mode = "idle";
    };

    const handleTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || touchStartX == null || touchStartY == null || lastTouchY == null) return;

      const {
        snap: currentSnap,
        yPeek: currentYPeek,
        onDragYChange: notifyDragY
      } = latestRef.current;
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      const stepY = touch.clientY - lastTouchY;

      if (mode === "idle") {
        // Ignore tiny jitter and let horizontal gestures pass through untouched
        if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          mode = "native";
          return;
        }

        if (currentSnap !== "full") {
          mode = "sheet";
        } else if (dy > 0 && el.scrollTop <= 0) {
          mode = "sheet";
        } else {
          mode = "native";
          return;
        }
      }

      if (mode === "native") {
        // Hand off mid-gesture when scrolling down at full reaches scrollTop === 0
        if (currentSnap === "full" && stepY > 0 && el.scrollTop <= 0) {
          mode = "sheet";
          sheetY = 0;
        } else {
          lastTouchY = touch.clientY;
          return;
        }
      }

      // Sheet-controlled gesture: prevent browser scroll/rubber-band and route delta seamlessly between sheetY and scrollTop
      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = stepY / dt;
      lastTouchY = touch.clientY;
      lastTime = now;

      if (stepY < 0) {
        // Moving finger UP: move sheet toward 0 first, then seamlessly scroll content
        const upward = -stepY;
        const moveSheet = Math.min(sheetY, upward);
        sheetY -= moveSheet;
        const leftoverScroll = upward - moveSheet;
        if (leftoverScroll > 0) {
          el.scrollTop += leftoverScroll;
        }
      } else if (stepY > 0) {
        // Moving finger DOWN: scroll content back to 0 first, then pull sheet down
        const downward = stepY;
        const scrollBack = Math.min(el.scrollTop, downward);
        if (scrollBack > 0) {
          el.scrollTop -= scrollBack;
        }
        const moveSheetDown = downward - scrollBack;
        if (moveSheetDown > 0) {
          sheetY = Math.min(currentYPeek, sheetY + moveSheetDown);
        }
      }

      setDragY(sheetY);
      notifyDragY?.(sheetY);
    };

    const handleTouchEnd = () => {
      const wasSheet = mode === "sheet";
      touchStartX = null;
      touchStartY = null;
      lastTouchY = null;
      mode = "idle";

      if (!wasSheet) return;

      const {
        viewportHeight: vh,
        peekHeightPx: peekPx,
        fullHeight: fh,
        onSnapChange: notifySnap,
        onDragYChange: notifyDragY
      } = latestRef.current;

      setDragY(null);
      notifyDragY?.(null);

      // If the user dragged all the way up and continued scrolling into the list, lock at full
      if (sheetY <= 0 && el.scrollTop > 0) {
        notifySnap("full");
      } else {
        notifySnap(nearestSnapFromY(sheetY, velocityY, vh, peekPx, fh));
      }
    };

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, []);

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
    if (suppressHeaderClickRef.current) return;
    if (snap === "peek") onSnapChange("half");
    else if (snap === "half") onSnapChange("full");
    else onSnapChange("peek");
  };

  // Pure GPU-composited transform transition (zero layout/height thrashing; critically damped so y never overshoots < 0)
  const transition =
    effectiveDragY !== null
      ? { duration: 0 }
      : reducedMotion
        ? { duration: 0.14 }
        : { type: "spring" as const, stiffness: 400, damping: 42, mass: 0.9 };

  return (
    <motion.section
      aria-label={ariaLabel}
      initial={
        animateFromBottom ? (reducedMotion ? { y: targetY, opacity: 0 } : { y: fullHeight }) : false
      }
      animate={{ y: currentY, opacity: 1 }}
      exit={animateFromBottom ? (reducedMotion ? { opacity: 0 } : { y: fullHeight }) : undefined}
      transition={transition}
      style={{ height: fullHeight }}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-3xl border-t border-border/80 bg-card bg-linear-to-b from-white/[0.04] to-transparent shadow-(--shadow-tactile-surface) will-change-transform sm:hidden",
        className
      )}>
      {/* Draggable header area — vertical drags work everywhere (including starting from inputs/chips), horizontal panning passes through */}
      <div
        ref={headerRef}
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerEnd}
        onPointerCancel={handleHeaderPointerEnd}
        onClickCapture={(event) => {
          if (suppressHeaderClickRef.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        className="shrink-0 touch-pan-x select-none">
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

      {/* Scrollable body — always visible (viewport clips below the fold at peek/half) with continuous drag-to-scroll handoff */}
      <div
        ref={scrollBodyRef}
        onWheel={handleBodyWheel}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-none border-t border-border/50 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        {children}
      </div>
    </motion.section>
  );
}
