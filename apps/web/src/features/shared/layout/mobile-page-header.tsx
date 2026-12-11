import { CaretLeftIcon, CheckIcon, ExportIcon } from "@phosphor-icons/react";
import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import * as React from "react";

import { cn } from "@/lib/utils";

interface MobilePageHeaderProps {
  /** Compact title revealed in the center once the page scrolls (or immediately if alwaysShowTitle is true). */
  title?: string;
  /** Parent fallback route for the iOS-style circular back button. */
  backTo?: "/" | "/estaciones" | "/incidentes";
  /** Optional trailing action controls (circular icon button). */
  trailing?: React.ReactNode;
  /** Show the centered title even at scrollY = 0. */
  alwaysShowTitle?: boolean;
}

export function MobilePageHeader({
  title,
  backTo,
  trailing,
  alwaysShowTitle = false
}: MobilePageHeaderProps) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const [scrolled, setScrolled] = React.useState(false);

  const hasLeadingOrTrailing = Boolean(backTo || trailing);
  const scrollThreshold = hasLeadingOrTrailing ? 24 : 48;

  React.useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > scrollThreshold);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [scrollThreshold]);

  const showTitle = Boolean(title) && (alwaysShowTitle || scrolled);

  if (!hasLeadingOrTrailing && !title) {
    return null;
  }

  if (!hasLeadingOrTrailing) {
    const scrollToTop = () => {
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    };

    return (
      <div
        aria-hidden={!showTitle}
        className={cn(
          "fixed inset-x-0 top-0 z-40 border-b border-border/60 bg-background/82 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 transition-opacity duration-200 sm:hidden",
          showTitle ? "opacity-100" : "pointer-events-none opacity-0"
        )}>
        <button
          type="button"
          tabIndex={showTitle ? 0 : -1}
          onClick={scrollToTop}
          aria-label={`Volver arriba: ${title}`}
          className="flex h-13 w-full cursor-pointer touch-manipulation items-center justify-center">
          <span className="block truncate text-sm font-semibold tracking-tight text-foreground">
            {title}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "sticky top-0 z-40 -mx-4 mb-2 border-b px-4 pt-[env(safe-area-inset-top)] transition-[background-color,border-color] duration-200 sm:hidden",
        scrolled
          ? "border-border/60 bg-background/82 backdrop-blur-xl backdrop-saturate-150"
          : "border-transparent bg-transparent"
      )}>
      <div className="grid h-13 grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2">
        {/* Leading circular back button */}
        <div className="flex items-center justify-start">
          {backTo && (
            <Link
              to={backTo}
              onClick={(event) => {
                if (canGoBack) {
                  event.preventDefault();
                  router.history.back();
                }
              }}
              aria-label="Volver"
              className="inline-flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-full border border-border/70 bg-card/85 bg-linear-to-b from-white/[0.05] to-transparent text-foreground shadow-(--shadow-tactile) backdrop-blur-md transition-[background-color,box-shadow,transform] active:scale-95 active:shadow-(--shadow-tactile-pressed) motion-reduce:active:scale-100">
              <CaretLeftIcon
                className="size-4.5 -translate-x-px"
                weight="bold"
                aria-hidden="true"
              />
            </Link>
          )}
        </div>

        {/* Center title */}
        <div className="min-w-0 text-center">
          {title && (
            <span
              aria-hidden={!showTitle}
              className={cn(
                "block truncate text-sm font-semibold tracking-tight text-foreground transition-opacity duration-200",
                showTitle ? "opacity-100" : "pointer-events-none opacity-0"
              )}>
              {title}
            </span>
          )}
        </div>

        {/* Trailing slot */}
        <div className="flex items-center justify-end gap-2">{trailing}</div>
      </div>
    </div>
  );
}

interface MobileHeaderShareButtonProps {
  title: string;
}

export function MobileHeaderShareButton({ title }: MobileHeaderShareButtonProps) {
  const [copied, setCopied] = React.useState(false);

  async function handleShare() {
    const url = window.location.href;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // User cancelled native share sheet; do not fall back to clipboard.
        return;
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={copied ? "Enlace copiado" : "Compartir"}
      className="inline-flex size-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-border/70 bg-card/85 bg-linear-to-b from-white/[0.05] to-transparent text-foreground shadow-(--shadow-tactile) backdrop-blur-md transition-[background-color,box-shadow,transform] active:scale-95 active:shadow-(--shadow-tactile-pressed) motion-reduce:active:scale-100">
      {copied ? (
        <CheckIcon
          className="size-4 text-success"
          weight="bold"
          aria-hidden="true"
        />
      ) : (
        <ExportIcon
          className="size-4"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
