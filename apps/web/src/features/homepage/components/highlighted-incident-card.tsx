import { FireTruckIcon, GarageIcon, WarningIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { formatRelativeTime } from "@/lib/utils";

import type { HighlightedIncidentItem } from "@/features/homepage/functions/get-highlighted-incidents";

function TopographicFallback() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-muted/60">
      <svg
        viewBox="0 0 360 200"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="h-full w-full">
        <g
          fill="none"
          stroke="var(--primary)"
          strokeOpacity={0.18}
          strokeWidth={1.2}>
          <path d="M-20 140 Q 90 60, 190 110 T 380 80" />
          <path d="M-20 105 Q 110 30, 210 85 T 380 48" />
          <path d="M-20 175 Q 120 100, 220 145 T 380 120" />
          <circle
            cx={185}
            cy={102}
            r={38}
          />
          <circle
            cx={185}
            cy={102}
            r={68}
          />
        </g>
        <circle
          cx={185}
          cy={102}
          r={14}
          fill="var(--primary)"
          fillOpacity={0.14}
        />
        <circle
          cx={185}
          cy={102}
          r={4.5}
          fill="var(--primary)"
          stroke="var(--card)"
          strokeWidth={2}
        />
      </svg>
      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full border border-border/60 bg-card/85 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground backdrop-blur-md">
        <WarningIcon
          className="size-3 text-primary"
          aria-hidden="true"
        />
        Sin coordenadas
      </span>
    </div>
  );
}

export function HighlightedIncidentCard({ incident }: { incident: HighlightedIncidentItem }) {
  const dispatchType = incident.dispatchTypeName ?? "Sin tipo";

  return (
    <Link
      to="/incidentes/$slug"
      params={{ slug: incident.slug }}
      className="group flex h-full">
      <article className="flex w-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-card bg-linear-to-b from-white/[0.03] to-transparent shadow-(--shadow-tactile-surface) transition-shadow duration-200 not-dark:bg-clip-padding group-hover:shadow-md">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
          {incident.mapImageUrl ? (
            <img
              src={`${incident.mapImageUrl}&w=640`}
              srcSet={`${incident.mapImageUrl}&w=640 640w, ${incident.mapImageUrl} 1280w`}
              sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
              width={640}
              height={360}
              alt={`Mapa del incidente ${incident.importantDetails}`}
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <TopographicFallback />
          )}
        </div>

        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate font-semibold text-primary">{dispatchType}</span>
            <span
              className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums first-letter:uppercase"
              suppressHydrationWarning>
              {formatRelativeTime(incident.incidentTimestamp)}
            </span>
          </div>

          <h3 className="mt-1.5 line-clamp-2 text-[15px] leading-snug font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
            {incident.importantDetails}
          </h3>
          <p className="mt-1 line-clamp-1 text-[13px] leading-normal text-muted-foreground">
            {incident.address}
          </p>

          <div className="mt-auto flex items-center gap-3.5 pt-3.5 text-xs font-medium text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <GarageIcon className="size-3.5 shrink-0 text-muted-foreground/80" />
              {incident.dispatchedStationsCount}{" "}
              {incident.dispatchedStationsCount === 1 ? "estación" : "estaciones"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FireTruckIcon className="size-3.5 shrink-0 text-muted-foreground/80" />
              {incident.dispatchedVehiclesCount}{" "}
              {incident.dispatchedVehiclesCount === 1 ? "unidad" : "unidades"}
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
}

export function HighlightedIncidentCardSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-(--shadow-tactile-surface)">
      <Skeleton className="aspect-[16/9] w-full rounded-none" />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        <Skeleton className="mt-2 h-4 w-4/5" />
        <Skeleton className="mt-1.5 h-3.5 w-3/5" />
        <div className="mt-auto flex gap-3.5 pt-3.5">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      </div>
    </div>
  );
}
