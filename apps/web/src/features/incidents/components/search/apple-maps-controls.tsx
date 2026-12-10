import {
  CalendarBlankIcon,
  FireIcon,
  FireTruckIcon,
  GarageIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  SpinnerIcon,
  TagIcon,
  XIcon
} from "@phosphor-icons/react";
import { subDays } from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  DateRangeFilterContent,
  DateRangeFilterPopover
} from "@/features/incidents/components/search/date-range-filter";
import {
  IncidentTypeFilterContent,
  IncidentTypeFilterPopover
} from "@/features/incidents/components/search/incident-type-filter";
import {
  StationFilterContent,
  StationFilterPopover
} from "@/features/incidents/components/search/station-filter";
import { Button } from "@/features/shared/ui/button";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue
} from "@/features/shared/ui/select";
import {
  Sheet,
  SheetClose,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger
} from "@/features/shared/ui/sheet";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import type { FilterStation } from "@/features/incidents/functions/list-filter-stations";
import type { IncidentTypeListItem } from "@/features/incidents/functions/list-incident-types";
import type { IncidentsSort } from "@/features/incidents/functions/list-incidents";

export const INCIDENTS_SORT_OPTIONS = [
  { value: "newest", label: "Más recientes" },
  { value: "most-dispatched", label: "Más despachados" },
  { value: "oldest", label: "Más antiguos" },
  { value: "least-dispatched", label: "Menos despachados" }
] as const;

type DatePreset = "today" | "7d" | null;

function getActiveDatePreset(start?: string, end?: string): DatePreset {
  if (!start || end) return null;
  const startMs = Date.parse(start);
  if (Number.isNaN(startMs)) return null;
  const diffHours = (Date.now() - startMs) / (1000 * 60 * 60);
  if (diffHours <= 26) return "today";
  if (diffHours >= 150 && diffHours <= 185) return "7d";
  return null;
}

interface IncidentsSearchInputProps {
  stations: FilterStation[];
  incidentTypes: IncidentTypeListItem[];
  onFocusInput?: () => void;
  className?: string;
}

export function IncidentsSearchInput({
  stations,
  incidentTypes,
  onFocusInput,
  className
}: IncidentsSearchInputProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [value, setValue] = useState(search.q ?? "");
  const [focused, setFocused] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setValue(search.q ?? "");
  }, [search.q]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const commitQuery = (next: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void navigate({
        search: (prev) => ({ ...prev, q: next.trim() || undefined }),
        replace: true,
        resetScroll: false
      });
    }, 250);
  };

  const handleChange = (next: string) => {
    setValue(next);
    commitQuery(next);
  };

  const handleClear = () => {
    setValue("");
    if (debounceRef.current) clearTimeout(debounceRef.current);
    void navigate({
      search: (prev) => ({ ...prev, q: undefined }),
      replace: true,
      resetScroll: false
    });
  };

  // Smart suggestions: promote matching stations or incident types into structured filters
  const suggestions = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (query.length < 2) return [];

    const matchedStations = stations
      .filter((s) => s.displayName.toLowerCase().includes(query))
      .slice(0, 2)
      .map((s) => ({
        kind: "station" as const,
        id: String(s.id),
        label: s.displayName
      }));

    const matchedTypes = incidentTypes
      .filter((t) => t.name.toLowerCase().includes(query))
      .slice(0, 2)
      .map((t) => ({
        kind: "type" as const,
        id: t.code,
        label: t.name
      }));

    return [...matchedStations, ...matchedTypes];
  }, [value, stations, incidentTypes]);

  const applySuggestion = (item: (typeof suggestions)[number]) => {
    setValue("");
    setFocused(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (item.kind === "station") {
      void navigate({
        search: (prev) => {
          const current = prev.stations ?? [];
          const next = current.includes(item.id) ? current : [...current, item.id];
          return { ...prev, q: undefined, stations: next };
        },
        replace: true,
        resetScroll: false
      });
    } else {
      void navigate({
        search: (prev) => {
          const current = prev.incidentCodes ?? [];
          const next = current.includes(item.id) ? current : [...current, item.id];
          return { ...prev, q: undefined, incidentCodes: next };
        },
        replace: true,
        resetScroll: false
      });
    }
  };

  return (
    <div className={cn("relative", className)}>
      <div className="relative flex items-center rounded-xl border border-input bg-muted/75 shadow-(--shadow-tactile-recessed) transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
        <MagnifyingGlassIcon
          className="pointer-events-none ml-3 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => {
            setFocused(true);
            onFocusInput?.();
          }}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 150);
          }}
          placeholder="Buscar incidente, lugar o estación..."
          aria-label="Buscar incidentes"
          className="h-10 w-full min-w-0 bg-transparent px-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground/75 sm:h-9 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Limpiar búsqueda"
            className="mr-1.5 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>

      {focused && suggestions.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border/80 bg-popover/95 p-1 shadow-(--shadow-tactile-surface) backdrop-blur-xl">
          {suggestions.map((item) => (
            <button
              key={`${item.kind}-${item.id}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySuggestion(item)}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent/70">
              {item.kind === "station" ? (
                <GarageIcon className="size-4 shrink-0 text-primary" />
              ) : (
                <TagIcon className="size-4 shrink-0 text-primary" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                {item.label}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {item.kind === "station" ? "Estación" : "Tipo"}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface IncidentsQuickChipsProps {
  stations: FilterStation[];
  incidentTypes: IncidentTypeListItem[];
  variant: "floating" | "inline";
  useMobileFilterSheet?: boolean;
  className?: string;
}

export function IncidentsQuickChips({
  stations,
  incidentTypes,
  variant,
  useMobileFilterSheet = variant === "floating",
  className
}: IncidentsQuickChipsProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const stationItems = useMemo(
    () =>
      stations.map((station) => ({
        value: station.id.toString(),
        label: station.displayName
      })),
    [stations]
  );

  const activeDatePreset = getActiveDatePreset(search.start, search.end);
  const isOpenActive = search.open === true;
  const isBigActive = search.sort === "most-dispatched";
  const activeFiltersCount =
    (search.stations?.length ?? 0) +
    (search.incidentCodes?.length ?? 0) +
    (search.start || search.end ? 1 : 0) +
    (search.open != null ? 1 : 0);

  const hasAnyFilter = activeFiltersCount > 0 || Boolean(search.q) || isBigActive;

  const chipBase =
    variant === "floating"
      ? "inline-flex h-9 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap backdrop-blur-xl backdrop-saturate-150 transition-[background-color,border-color,color,box-shadow,transform] active:scale-95 motion-reduce:active:scale-100"
      : "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow]";

  const chipInactive =
    variant === "floating"
      ? "border-border/80 bg-card/85 bg-linear-to-b from-white/[0.06] to-transparent text-foreground shadow-(--shadow-tactile)"
      : "border-border/70 bg-secondary/70 text-foreground/90 hover:bg-accent";

  const chipActive =
    "border-primary/40 bg-primary bg-linear-to-b from-white/16 to-transparent text-primary-foreground shadow-(--shadow-tactile-primary)";

  const toggleOpen = () => {
    void navigate({
      search: (prev) => ({ ...prev, open: prev.open === true ? undefined : true }),
      replace: true,
      resetScroll: false
    });
  };

  const toggleDatePreset = (preset: "today" | "7d") => {
    void navigate({
      search: (prev) => {
        if (activeDatePreset === preset) {
          return { ...prev, start: undefined, end: undefined };
        }
        const now = new Date();
        const start =
          preset === "today"
            ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
            : subDays(now, 7).toISOString();
        return { ...prev, start, end: undefined };
      },
      replace: true,
      resetScroll: false
    });
  };

  const toggleBig = () => {
    void navigate({
      search: (prev) => ({
        ...prev,
        sort: prev.sort === "most-dispatched" ? "newest" : "most-dispatched"
      }),
      replace: true,
      resetScroll: false
    });
  };

  const handleResetFilters = () => {
    void navigate({
      search: (prev) => ({
        zoom: prev.zoom,
        northBound: prev.northBound,
        southBound: prev.southBound,
        eastBound: prev.eastBound,
        westBound: prev.westBound
      }),
      replace: true,
      resetScroll: false
    });
  };

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className
      )}>
      <button
        type="button"
        onClick={toggleOpen}
        aria-pressed={isOpenActive}
        className={cn(chipBase, isOpenActive ? chipActive : chipInactive)}>
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 rounded-full",
            isOpenActive ? "bg-primary-foreground" : "bg-success"
          )}
        />
        En curso
      </button>

      <button
        type="button"
        onClick={() => toggleDatePreset("today")}
        aria-pressed={activeDatePreset === "today"}
        className={cn(chipBase, activeDatePreset === "today" ? chipActive : chipInactive)}>
        <CalendarBlankIcon className="size-3.5" />
        Hoy
      </button>

      <button
        type="button"
        onClick={() => toggleDatePreset("7d")}
        aria-pressed={activeDatePreset === "7d"}
        className={cn(chipBase, activeDatePreset === "7d" ? chipActive : chipInactive)}>
        7 días
      </button>

      <button
        type="button"
        onClick={toggleBig}
        aria-pressed={isBigActive}
        className={cn(chipBase, isBigActive ? chipActive : chipInactive)}>
        <FireTruckIcon className="size-3.5" />
        Grandes
      </button>

      {useMobileFilterSheet ? (
        <Sheet>
          <SheetTrigger
            render={
              <button
                type="button"
                className={cn(chipBase, activeFiltersCount > 0 ? chipActive : chipInactive)}
              />
            }>
            <SlidersHorizontalIcon className="size-3.5" />
            <span>Filtros</span>
            {activeFiltersCount > 0 && (
              <span className="font-mono text-[11px]">{activeFiltersCount}</span>
            )}
          </SheetTrigger>
          <SheetPopup
            side="bottom"
            className="max-h-[82dvh] rounded-t-3xl border-t border-border/80 bg-card/95 backdrop-blur-xl">
            <SheetHeader>
              <SheetTitle>Filtrar incidentes</SheetTitle>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <SheetPanel>
                <div className="flex flex-col gap-6 pb-4">
                  <StationFilterContent
                    inputId="stations-select-mobile"
                    stationItems={stationItems}
                  />
                  <IncidentTypeFilterContent
                    incidentTypes={incidentTypes}
                    inputId="incident-types-select-mobile"
                  />
                  <DateRangeFilterContent />
                </div>
              </SheetPanel>
            </div>
            <SheetFooter className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <SheetClose
                render={
                  <Button
                    className="w-full"
                    disabled={!hasAnyFilter}
                    variant="outline"
                    onClick={handleResetFilters}
                  />
                }>
                Limpiar filtros
              </SheetClose>
            </SheetFooter>
          </SheetPopup>
        </Sheet>
      ) : (
        <>
          <StationFilterPopover stationItems={stationItems} />
          <IncidentTypeFilterPopover incidentTypes={incidentTypes} />
          <DateRangeFilterPopover />
        </>
      )}

      {hasAnyFilter && (
        <button
          type="button"
          onClick={handleResetFilters}
          className={cn(chipBase, chipInactive, "text-muted-foreground hover:text-foreground")}>
          <XIcon className="size-3.5" />
          Limpiar
        </button>
      )}
    </div>
  );
}

interface IncidentsSummaryBarProps {
  count: number;
  isPending: boolean;
  isFetching: boolean;
}

export function IncidentsSummaryBar({ count, isPending, isFetching }: IncidentsSummaryBarProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const currentSort = (search.sort ?? "newest") as IncidentsSort;

  const handleSortChange = (sort: IncidentsSort) => {
    void navigate({
      search: (prev) => ({ ...prev, sort }),
      replace: true,
      resetScroll: false
    });
  };

  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-1.5">
        {isPending ? (
          <span>Buscando incidentes...</span>
        ) : (
          <span className="font-medium text-foreground tabular-nums">
            {count.toLocaleString("es-CR")} {count === 1 ? "incidente" : "incidentes"}
          </span>
        )}
        {isFetching && !isPending && (
          <SpinnerIcon
            className="size-3.5 animate-spin text-primary"
            aria-label="Actualizando"
          />
        )}
      </div>

      <Select
        value={currentSort}
        items={INCIDENTS_SORT_OPTIONS}
        onValueChange={(value) => handleSortChange(value as IncidentsSort)}>
        <SelectTrigger
          size="sm"
          className="min-h-7 w-auto min-w-0 gap-1.5 rounded-lg border-transparent bg-transparent px-2 text-xs shadow-none hover:bg-accent/60">
          <SelectValue placeholder="Ordenar" />
        </SelectTrigger>
        <SelectPopup>
          {INCIDENTS_SORT_OPTIONS.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

export { FireIcon };
