import { motion } from "motion/react";
import * as React from "react";

export type SheetSnap = "peek" | "half" | "full";

const PEEK_HEIGHT_PX = 152;
const HALF_RATIO = 0.52;
const FULL_RATIO = 0.88;

function getSnapHeight(snap: SheetSnap, viewportHeight: number): number {
  if (snap === "peek") return PEEK_HEIGHT_PX;
  if (snap === "half")
    return Math.max(PEEK_HEIGHT_PX + 120, Math.round(viewportHeight * HALF_RATIO));
  return Math.max(PEEK_HEIGHT_PX + 240, Math.round(viewportHeight * FULL_RATIO));
}

function nearestSnap(height: number, velocityY: number, viewportHeight: number): SheetSnap {
  const peek = getSnapHeight("peek", viewportHeight);
  const half = getSnapHeight("half", viewportHeight);
  const full = getSnapHeight("full", viewportHeight);

  // Fast swipe overrides pure distance
  if (velocityY < -0.45) {
    return height > (peek + half) / 2 ? "full" : "half";
  }
  if (velocityY > 0.45) {
    return height < (half + full) / 2 ? "peek" : "half";
  }

  const distPeek = Math.abs(height - peek);
  const distHalf = Math.abs(height - half);
  const distFull = Math.abs(height - full);

  if (distPeek <= distHalf && distPeek <= distFull) return "peek";
  if (distHalf <= distFull) return "half";
  return "full";
}

interface MobileBottomSheetProps {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  header: React.ReactNode;
  children: React.ReactNode;
}

export function MobileBottomSheet({
  snap,
  onSnapChange,
  header,
  children
}: MobileBottomSheetProps) {
  const [viewportHeight, setViewportHeight] = React.useState(844);
  const [dragHeight, setDragHeight] = React.useState<number | null>(null);
  const suppressHandleClickRef = React.useRef(false);

  const dragStateRef = React.useRef<{
    startY: number;
    startHeight: number;
    currentHeight: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  } | null>(null);

  React.useEffect(() => {
    const update = () => setViewportHeight(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const targetHeight = getSnapHeight(snap, viewportHeight);
  const currentHeight = dragHeight ?? targetHeight;

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isHandle = Boolean(target.closest("[data-sheet-handle]"));

    // Allow interactive controls inside the header (except the grab handle itself) to work normally
    if (!isHandle && target.closest("input, button, select, a, [role='combobox']")) {
      return;
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic or already-released pointer IDs
    }
    const now = performance.now();
    dragStateRef.current = {
      startY: event.clientY,
      startHeight: targetHeight,
      currentHeight: targetHeight,
      lastY: event.clientY,
      lastTime: now,
      velocityY: 0,
      moved: false
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    const deltaY = event.clientY - state.startY;
    if (Math.abs(deltaY) > 6) {
      state.moved = true;
    }

    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    state.velocityY = (event.clientY - state.lastY) / dt;
    state.lastY = event.clientY;
    state.lastTime = now;

    const minH = PEEK_HEIGHT_PX - 24;
    const maxH = getSnapHeight("full", viewportHeight) + 20;
    const nextHeight = Math.min(maxH, Math.max(minH, state.startHeight - deltaY));
    state.currentHeight = nextHeight;
    setDragHeight(nextHeight);
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const finalHeight = state.currentHeight;
    const velocityY = state.velocityY;
    const didMove = state.moved;
    dragStateRef.current = null;
    setDragHeight(null);

    if (didMove) {
      suppressHandleClickRef.current = true;
      window.setTimeout(() => {
        suppressHandleClickRef.current = false;
      }, 100);
      onSnapChange(nearestSnap(finalHeight, velocityY, viewportHeight));
    }
  };

  const cycleSnap = () => {
    if (suppressHandleClickRef.current) {
      return;
    }
    if (snap === "peek") onSnapChange("half");
    else if (snap === "half") onSnapChange("full");
    else onSnapChange("peek");
  };

  return (
    <motion.section
      aria-label="Resultados de incidentes"
      initial={false}
      animate={{ height: currentHeight }}
      transition={
        dragHeight !== null
          ? { duration: 0 }
          : { type: "spring", stiffness: 420, damping: 38, mass: 0.9 }
      }
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-3xl border-t border-border/80 bg-card/92 bg-linear-to-b from-white/[0.05] to-transparent shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 sm:hidden">
      {/* Draggable header area */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="shrink-0 touch-none select-none">
        <button
          type="button"
          data-sheet-handle
          onClick={cycleSnap}
          aria-label="Cambiar altura del panel de incidentes"
          className="flex w-full cursor-grab touch-none items-center justify-center pt-3 pb-2.5 active:cursor-grabbing">
          <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
        </button>

        <div className="px-4 pb-3">{header}</div>
      </div>

      {/* Scrollable results body — hidden cleanly at peek, clears floating bottom tab bar */}
      <div
        className={
          snap === "peek"
            ? "pointer-events-none min-h-0 flex-1 overflow-hidden opacity-0"
            : "min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border/50 pb-24"
        }>
        {children}
      </div>
    </motion.section>
  );
}
