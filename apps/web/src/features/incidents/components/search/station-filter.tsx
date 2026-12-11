import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { useSearchListbox } from "@/features/incidents/components/search/use-search-listbox";
import { normalizeSearchText } from "@/features/incidents/lib/search-text";
import { Button } from "@/features/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/features/shared/ui/popover";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

export type StationOption = {
  value: string;
  label: string;
};

export function StationFilterContent({
  stationItems,
  inputId = "stations-select",
  autoFocus = false,
  className,
  listClassName
}: {
  stationItems: StationOption[];
  inputId?: string;
  autoFocus?: boolean;
  className?: string;
  listClassName?: string;
}) {
  const navigate = Route.useNavigate();
  const { stations } = Route.useSearch();
  const [query, setQuery] = useState("");

  const selectedSet = useMemo(() => new Set(stations ?? []), [stations]);

  const selectedItems = useMemo(
    () =>
      (stations ?? [])
        .map((id) => stationItems.find((item) => item.value === id))
        .filter((item): item is StationOption => item != null),
    [stations, stationItems]
  );

  const filteredItems = useMemo(() => {
    const normalized = normalizeSearchText(query.trim());
    if (!normalized) return stationItems;
    return stationItems.filter((item) => normalizeSearchText(item.label).includes(normalized));
  }, [query, stationItems]);

  const toggleStation = (stationId: string) => {
    void navigate({
      search: (prev) => {
        const current = prev.stations ?? [];
        const next = current.includes(stationId)
          ? current.filter((id) => id !== stationId)
          : [...current, stationId];
        return { ...prev, stations: next.length > 0 ? next : undefined };
      },
      replace: true,
      resetScroll: false
    });
  };

  const clearStations = () => {
    void navigate({
      search: (prev) => ({ ...prev, stations: undefined }),
      replace: true,
      resetScroll: false
    });
  };

  const {
    activeIndex,
    activeDescendantId,
    getOptionId,
    handleKeyDown,
    listboxId,
    resetActiveIndex
  } = useSearchListbox({
    itemCount: filteredItems.length,
    onActivate: (index) => {
      const item = filteredItems[index];
      if (item) toggleStation(item.value);
    },
    onEscape: () => setQuery("")
  });

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    resetActiveIndex();
  };

  const hasMatches = filteredItems.length > 0;
  const listClasses = cn(
    "max-h-72 overflow-y-auto overscroll-contain border-t border-border/60 p-1.5",
    listClassName
  );

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="flex flex-col gap-2.5 p-3 pb-2.5">
        <div className="relative flex items-center rounded-xl border border-input bg-muted/75 shadow-(--shadow-tactile-recessed) transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
          <MagnifyingGlassIcon
            className="pointer-events-none ml-3 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={inputId}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={hasMatches}
            aria-controls={hasMatches ? listboxId : undefined}
            aria-activedescendant={activeDescendantId}
            autoFocus={autoFocus}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={resetActiveIndex}
            placeholder="Buscar estación..."
            aria-label="Buscar estaciones"
            className="h-9 w-full min-w-0 bg-transparent px-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground/75 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              aria-label="Limpiar búsqueda de estaciones"
              className="mr-1.5 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <XIcon className="size-3.5" />
            </button>
          )}
        </div>

        {selectedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedItems.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => toggleStation(item.value)}
                aria-label={`Quitar estación ${item.label}`}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary/30 bg-primary/14 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/22">
                <span className="max-w-40 truncate">{item.label}</span>
                <XIcon
                  className="size-3 shrink-0 opacity-75"
                  aria-hidden="true"
                />
              </button>
            ))}
            {selectedItems.length > 1 && (
              <button
                type="button"
                onClick={clearStations}
                className="cursor-pointer px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                Limpiar
              </button>
            )}
          </div>
        )}
      </div>

      {hasMatches ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Estaciones"
          aria-multiselectable="true"
          className={listClasses}>
          {filteredItems.map((item, index) => {
            const selected = selectedSet.has(item.value);
            return (
              <button
                key={item.value}
                id={getOptionId(index)}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => toggleStation(item.value)}
                onMouseDown={(e) => e.preventDefault()}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors sm:py-1.5",
                  selected
                    ? "bg-primary/12 font-medium text-foreground hover:bg-primary/18"
                    : "text-foreground/90 hover:bg-accent/70",
                  index === activeIndex && "bg-accent/80"
                )}>
                <span className="inline-flex size-4 shrink-0 items-center justify-center">
                  {selected && (
                    <CheckIcon
                      className="size-4 text-primary"
                      weight="bold"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={listClasses}>
          <p className="py-6 text-center text-sm text-muted-foreground">
            No se encontraron estaciones.
          </p>
        </div>
      )}
    </div>
  );
}

export function StationFilterPopover({
  stationItems,
  inputId = "stations-select-desktop",
  triggerLabel = "Estaciones",
  triggerClassName
}: {
  stationItems: StationOption[];
  inputId?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const { stations } = Route.useSearch();
  const selectedCount = stations?.length ?? 0;

  return (
    <Popover
      onOpenChange={setOpen}
      open={open}>
      <PopoverTrigger
        render={
          <Button
            className={triggerClassName}
            size="sm"
            variant="outline"
          />
        }>
        <span>{triggerLabel}</span>
        {selectedCount > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground/15 px-1 font-mono text-[11px] font-semibold">
            {selectedCount}
          </span>
        )}
        <CaretDownIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        noPadding
        className="w-[min(22rem,calc(100vw-2rem))]"
        sideOffset={8}>
        <StationFilterContent
          autoFocus
          inputId={inputId}
          stationItems={stationItems}
        />
      </PopoverContent>
    </Popover>
  );
}
