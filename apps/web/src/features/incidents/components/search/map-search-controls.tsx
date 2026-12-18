import {
  CaretDownIcon,
  GarageIcon,
  MagnifyingGlassIcon,
  SpinnerIcon,
  TagIcon,
  XIcon
} from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  DateRangeCalendar,
  DateRangeFilterMenu,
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
import { normalizeSearchText } from "@/features/incidents/lib/search-text";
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
  SheetTitle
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

interface IncidentsSearchInputProps {
  stations: FilterStation[];
  incidentTypes: IncidentTypeListItem[];
  onFocusInput?: () => void;
  onCancelMobile?: () => void;
  showMobileCancel?: boolean;
  className?: string;
}

export function IncidentsSearchInput({
  stations,
  incidentTypes,
  onFocusInput,
  onCancelMobile,
  showMobileCancel = false,
  className
}: IncidentsSearchInputProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState(search.q ?? "");
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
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
    setActiveIndex(-1);
    commitQuery(next);
  };

  const handleClear = () => {
    setValue("");
    setActiveIndex(-1);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    void navigate({
      search: (prev) => ({ ...prev, q: undefined }),
      replace: true,
      resetScroll: false
    });
  };

  const suggestions = useMemo(() => {
    const query = normalizeSearchText(value.trim());
    if (query.length < 2) return [];

    const matchedStations = stations
      .filter((s) => normalizeSearchText(s.displayName).includes(query))
      .slice(0, 2)
      .map((s) => ({
        kind: "station" as const,
        id: String(s.id),
        label: s.displayName
      }));

    const matchedTypes = incidentTypes
      .filter((t) => normalizeSearchText(t.name).includes(query))
      .slice(0, 2)
      .map((t) => ({
        kind: "type" as const,
        id: t.code,
        label: t.name
      }));

    return [...matchedStations, ...matchedTypes];
  }, [value, stations, incidentTypes]);

  const isDropdownOpen = focused && suggestions.length > 0;

  const applySuggestion = (item: (typeof suggestions)[number]) => {
    setValue("");
    setActiveIndex(-1);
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

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen) {
      if (event.key === "Escape") {
        inputRef.current?.blur();
        onCancelMobile?.();
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Enter" && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault();
      applySuggestion(suggestions[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setFocused(false);
      setActiveIndex(-1);
    }
  };

  const handleCancel = () => {
    setFocused(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
    onCancelMobile?.();
  };

  return (
    <div className={cn("relative flex items-center gap-2", className)}>
      <div className="relative flex min-w-0 flex-1 items-center rounded-xl border border-input bg-muted/75 shadow-(--shadow-tactile-recessed) transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
        <MagnifyingGlassIcon
          className="pointer-events-none ml-3 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isDropdownOpen}
          aria-controls={isDropdownOpen ? listboxId : undefined}
          aria-activedescendant={
            isDropdownOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            setFocused(true);
            onFocusInput?.();
          }}
          onBlur={() => {
            window.setTimeout(() => {
              setFocused(false);
              setActiveIndex(-1);
            }, 150);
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

      {showMobileCancel && focused && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleCancel}
          className="shrink-0 cursor-pointer px-1 text-sm font-medium text-primary sm:hidden">
          Cancelar
        </button>
      )}

      {isDropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border/80 bg-popover/95 p-1 shadow-(--shadow-tactile-surface) backdrop-blur-xl">
          {suggestions.map((item, index) => (
            <button
              key={`${item.kind}-${item.id}`}
              id={`${listboxId}-opt-${index}`}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySuggestion(item)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent/70",
                index === activeIndex && "bg-accent/80"
              )}>
              {item.kind === "station" ? (
                <GarageIcon
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
              ) : (
                <TagIcon
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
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

type MobileFilterSection = "stations" | "types" | "dates";

export function IncidentsQuickChips({
  stations,
  incidentTypes,
  variant,
  useMobileFilterSheet = variant === "floating",
  className
}: IncidentsQuickChipsProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [mobileSheet, setMobileSheet] = useState<MobileFilterSection | null>(null);
  const chipsContainerRef = useRef<HTMLDivElement | null>(null);
  const suppressChipClickRef = useRef(false);
  const chipDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  } | null>(null);

  const handleChipsPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = chipsContainerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    chipDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false
    };
  };

  const handleChipsPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = chipDragRef.current;
    const el = chipsContainerRef.current;
    if (!state || !el || state.pointerId !== event.pointerId) return;

    const dx = event.clientX - state.startX;
    if (!state.moved) {
      if (Math.abs(dx) < 4) return;
      state.moved = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic or already-released pointer IDs
      }
    }

    el.scrollLeft = state.startScrollLeft - dx;
  };

  const handleChipsPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = chipDragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (state.moved) {
      suppressChipClickRef.current = true;
      window.setTimeout(() => {
        suppressChipClickRef.current = false;
      }, 100);
    }

    chipDragRef.current = null;
  };

  const handleChipsWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const el = chipsContainerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      el.scrollLeft += event.deltaY;
    }
  };

  const stationItems = useMemo(
    () =>
      stations.map((station) => ({
        value: station.id.toString(),
        label: station.displayName
      })),
    [stations]
  );

  const stationsCount = search.stations?.length ?? 0;
  const typesCount = search.incidentCodes?.length ?? 0;
  const hasCustomDates = Boolean(search.start || search.end);

  const hasAnyFilter =
    search.open === true ||
    stationsCount > 0 ||
    typesCount > 0 ||
    hasCustomDates ||
    Boolean(search.q);

  // 40px touch targets on mobile (HIG), compact 32px pills on desktop
  const chipBase =
    variant === "floating"
      ? "inline-flex h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap backdrop-blur-xl backdrop-saturate-150 transition-[background-color,border-color,color,box-shadow,transform] active:scale-95 motion-reduce:active:scale-100"
      : "inline-flex h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] sm:h-8 sm:px-2.5";

  const chipInactive =
    variant === "floating"
      ? "border-border/80 bg-card/85 bg-linear-to-b from-white/[0.06] to-transparent text-foreground shadow-(--shadow-tactile)"
      : "border-border/70 bg-secondary/70 text-foreground/90 hover:bg-accent";

  const chipActive =
    "border-primary/40 bg-primary bg-linear-to-b from-white/16 to-transparent text-primary-foreground shadow-(--shadow-tactile-primary)";

  const desktopPopoverChipClass = (active: boolean) =>
    cn(
      "h-8 shrink-0 rounded-full px-3 text-xs font-medium shadow-none",
      active
        ? "border-primary/40 bg-primary text-primary-foreground [:hover,[data-pressed]]:bg-primary/90"
        : "border-border/70 bg-secondary/70 text-foreground/90 [:hover,[data-pressed]]:bg-accent"
    );

  const handleResetFilters = () => {
    void navigate({
      search: (prev) => ({
        ...prev,
        q: undefined,
        open: undefined,
        stations: undefined,
        incidentCodes: undefined,
        start: undefined,
        end: undefined
      }),
      replace: true,
      resetScroll: false
    });
  };

  const handleResetActiveSheet = () => {
    void navigate({
      search: (prev) => {
        if (mobileSheet === "stations") {
          return { ...prev, stations: undefined };
        }
        if (mobileSheet === "types") {
          return { ...prev, incidentCodes: undefined };
        }
        return { ...prev, start: undefined, end: undefined };
      },
      replace: true,
      resetScroll: false
    });
  };

  const activeSheetHasSelection =
    mobileSheet === "stations"
      ? stationsCount > 0
      : mobileSheet === "types"
        ? typesCount > 0
        : hasCustomDates;

  const mobileSheetTitle =
    mobileSheet === "stations"
      ? "Estaciones"
      : mobileSheet === "types"
        ? "Tipo de incidente"
        : "Rango personalizado";

  return (
    <div
      ref={chipsContainerRef}
      onPointerDown={handleChipsPointerDown}
      onPointerMove={handleChipsPointerMove}
      onPointerUp={handleChipsPointerEnd}
      onPointerCancel={handleChipsPointerEnd}
      onWheel={handleChipsWheel}
      onClickCapture={(event) => {
        if (suppressChipClickRef.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className={cn(
        "flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto pb-0.5 select-none sm:cursor-grab sm:active:cursor-grabbing [&::-webkit-scrollbar]:hidden",
        className
      )}>
      {useMobileFilterSheet ? (
        <>
          <DateRangeFilterMenu
            onSelectCustom={() => setMobileSheet("dates")}
            triggerClassName={cn(chipBase, hasCustomDates ? chipActive : chipInactive)}
          />

          <button
            type="button"
            onClick={() => setMobileSheet("stations")}
            className={cn(chipBase, stationsCount > 0 ? chipActive : chipInactive)}>
            <GarageIcon
              className="size-3.5"
              aria-hidden="true"
            />
            <span>Estaciones</span>
            {stationsCount > 0 && <span className="font-mono text-[11px]">{stationsCount}</span>}
            <CaretDownIcon
              className="size-3 opacity-70"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => setMobileSheet("types")}
            className={cn(chipBase, typesCount > 0 ? chipActive : chipInactive)}>
            <TagIcon
              className="size-3.5"
              aria-hidden="true"
            />
            <span>Tipo</span>
            {typesCount > 0 && <span className="font-mono text-[11px]">{typesCount}</span>}
            <CaretDownIcon
              className="size-3 opacity-70"
              aria-hidden="true"
            />
          </button>

          <Sheet
            open={mobileSheet !== null}
            onOpenChange={(open) => {
              if (!open) setMobileSheet(null);
            }}>
            <SheetPopup
              side="bottom"
              className="max-h-[82dvh] rounded-t-3xl border-t border-border/80 bg-card">
              <SheetHeader>
                <SheetTitle>{mobileSheetTitle}</SheetTitle>
              </SheetHeader>
              {mobileSheet === "dates" ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                  <SheetPanel>
                    <div className="pb-4">
                      <DateRangeCalendar />
                    </div>
                  </SheetPanel>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {mobileSheet === "stations" && (
                    <StationFilterContent
                      className="min-h-0 flex-1"
                      inputId="stations-select-mobile"
                      listClassName="max-h-none flex-1"
                      stationItems={stationItems}
                    />
                  )}
                  {mobileSheet === "types" && (
                    <IncidentTypeFilterContent
                      className="min-h-0 flex-1"
                      incidentTypes={incidentTypes}
                      inputId="incident-types-select-mobile"
                      listClassName="max-h-none flex-1"
                    />
                  )}
                </div>
              )}
              <SheetFooter className="flex-row gap-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                {activeSheetHasSelection && (
                  <Button
                    className="flex-1"
                    variant="outline"
                    onClick={() => {
                      handleResetActiveSheet();
                      setMobileSheet(null);
                    }}>
                    Limpiar
                  </Button>
                )}
                <SheetClose render={<Button className="flex-1" />}>Listo</SheetClose>
              </SheetFooter>
            </SheetPopup>
          </Sheet>
        </>
      ) : (
        <>
          <DateRangeFilterPopover triggerClassName={desktopPopoverChipClass(hasCustomDates)} />
          <StationFilterPopover
            stationItems={stationItems}
            triggerClassName={desktopPopoverChipClass(stationsCount > 0)}
          />
          <IncidentTypeFilterPopover
            incidentTypes={incidentTypes}
            triggerClassName={desktopPopoverChipClass(typesCount > 0)}
          />
        </>
      )}

      {hasAnyFilter && (
        <button
          type="button"
          onClick={handleResetFilters}
          className={cn(chipBase, chipInactive, "text-muted-foreground hover:text-foreground")}>
          <XIcon
            className="size-3.5"
            aria-hidden="true"
          />
          Limpiar
        </button>
      )}
    </div>
  );
}

interface IncidentsSummaryBarProps {
  count: number;
  totalCount?: number | null;
  isPending: boolean;
  isFetching: boolean;
}

export function IncidentsSummaryBar({
  count,
  totalCount,
  isPending,
  isFetching
}: IncidentsSummaryBarProps) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const currentSort = (search.sort ?? "newest") as IncidentsSort;

  if (!isPending && count === 0) {
    return null;
  }

  const handleSortChange = (sort: IncidentsSort) => {
    void navigate({
      search: (prev) => ({ ...prev, sort }),
      replace: true,
      resetScroll: false
    });
  };

  const hasMoreTotal = totalCount != null && totalCount > count;

  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-1.5">
        {isPending ? (
          <span>Buscando incidentes...</span>
        ) : hasMoreTotal ? (
          <span className="tabular-nums">
            Mostrando{" "}
            <span className="font-medium text-foreground">{count.toLocaleString("es-CR")}</span> de{" "}
            <span className="font-medium text-foreground">
              {totalCount.toLocaleString("es-CR")}
            </span>
          </span>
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
          aria-label="Ordenar incidentes"
          className="min-h-8 w-auto min-w-0 gap-1.5 rounded-lg border-transparent bg-transparent px-2 text-xs shadow-none hover:bg-accent/60 sm:min-h-7">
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
