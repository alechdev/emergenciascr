import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { SectionHeading } from "@/features/incidents/components/details/section-heading";

import type { IncidentPageNewsSource } from "@/features/incidents/functions/get-incident-page";

function SourceThumbnail({
  src,
  alt,
  outletName
}: {
  src: string | null;
  alt: string;
  outletName: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs tracking-wide text-muted-foreground uppercase">
        {outletName}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

/**
 * Full-bleed horizontal rail of attributed source articles. Card #1 aligns flush with the
 * `max-w-2xl` reading column on initial load, overflows to the right edge of the viewport,
 * and overflows both sides once scrolled.
 */
export function MediaCoverageCarousel({ sources }: { sources: IncidentPageNewsSource[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const syncWidth = () => {
      setViewportWidth(document.documentElement.clientWidth);
      updateScrollState();
    };
    syncWidth();
    window.addEventListener("resize", syncWidth, { passive: true });
    return () => window.removeEventListener("resize", syncWidth);
  }, [updateScrollState, sources.length]);

  const scrollByCards = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(380, Math.round(el.clientWidth * 0.55));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  if (sources.length === 0) return null;

  const railStyle: CSSProperties = viewportWidth
    ? {
        width: `${viewportWidth}px`,
        marginLeft: `calc(50% - ${viewportWidth / 2}px)`
      }
    : {
        width: "100vw",
        marginLeft: "calc(50% - 50vw)"
      };

  return (
    <section aria-labelledby="cobertura">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4">
        <SectionHeading
          id="cobertura"
          title="Cobertura en medios"
        />

        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => scrollByCards(-1)}
            disabled={!canScrollLeft}
            aria-label="Artículos anteriores"
            className="inline-flex size-8 items-center justify-center rounded-full border border-border/80 bg-background text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-30">
            <CaretLeftIcon className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCards(1)}
            disabled={!canScrollRight}
            aria-label="Artículos siguientes"
            className="inline-flex size-8 items-center justify-center rounded-full border border-border/80 bg-background text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-30">
            <CaretRightIcon className="size-4" />
          </button>
        </div>
      </div>

      <div
        className="mt-5"
        style={railStyle}>
        <div
          ref={scrollerRef}
          onScroll={updateScrollState}
          className="flex snap-x snap-mandatory [scroll-padding-inline:var(--carousel-inset)] [scrollbar-width:none] gap-5 overflow-x-auto [padding-inline:var(--carousel-inset)] pb-2 [--carousel-inset:max(1rem,calc((100%-42rem)/2))] sm:[--carousel-inset:max(1.5rem,calc((100%-42rem)/2))] [&::-webkit-scrollbar]:hidden">
          {sources.map((source) => (
            <a
              key={source.id}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex w-[82vw] max-w-[340px] shrink-0 snap-start flex-col gap-3 sm:w-[400px] sm:max-w-none">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-border/50 bg-muted">
                <SourceThumbnail
                  src={source.imageUrl}
                  alt={source.title}
                  outletName={source.outletName}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium tracking-wider uppercase">{source.outletName}</span>
                <span className="tabular-nums">
                  {formatCostaRicaDate(source.publishedAt, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true
                  })}
                </span>
              </div>

              <h3 className="line-clamp-3 text-base leading-snug font-medium text-foreground transition-colors group-hover:text-primary">
                {source.title}
              </h3>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
