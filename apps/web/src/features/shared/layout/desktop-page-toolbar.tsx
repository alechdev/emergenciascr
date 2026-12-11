import { ArrowLeftIcon, CheckIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import * as React from "react";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { cn } from "@/lib/utils";

interface DesktopPageToolbarProps {
  backTo: "/" | "/estaciones" | "/incidentes";
  backLabel: string;
  showCopyLink?: boolean;
  className?: string;
}

/**
 * Desktop counterpart to MobilePageHeader: a quiet bar aligned with the page
 * content for returning to the parent section or copying the current link.
 */
export function DesktopPageToolbar({
  backTo,
  backLabel,
  showCopyLink = true,
  className
}: DesktopPageToolbarProps) {
  const [copied, setCopied] = React.useState(false);
  const timeoutRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  async function handleCopyLink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;

    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = window.setTimeout(() => {
        setCopied(false);
        timeoutRef.current = null;
      }, 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  }

  return (
    <div className={cn("hidden items-center justify-between gap-4 sm:flex", className)}>
      <Link
        to={backTo}
        className="group inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeftIcon
          className="size-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transform-none"
          aria-hidden="true"
        />
        <span>{backLabel}</span>
      </Link>
      {showCopyLink && (
        <button
          type="button"
          onClick={handleCopyLink}
          aria-live="polite"
          className="-mr-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
          {copied ? (
            <>
              <CheckIcon
                className="size-4 text-success"
                weight="bold"
                aria-hidden="true"
              />
              <span className="text-foreground">Enlace copiado</span>
            </>
          ) : (
            <>
              <LinkSimpleIcon
                className="size-4"
                aria-hidden="true"
              />
              <span>Copiar enlace</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

interface DesktopPageToolbarSkeletonProps {
  showCopyLink?: boolean;
  className?: string;
}

export function DesktopPageToolbarSkeleton({
  showCopyLink = true,
  className
}: DesktopPageToolbarSkeletonProps) {
  return (
    <div className={cn("hidden items-center justify-between gap-4 sm:flex", className)}>
      <Skeleton className="h-5 w-24" />
      {showCopyLink && <Skeleton className="h-5 w-28" />}
    </div>
  );
}
