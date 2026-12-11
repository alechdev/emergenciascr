import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { useSearchListbox } from "@/features/incidents/components/search/use-search-listbox";
import { normalizeSearchText } from "@/features/incidents/lib/search-text";
import { Button } from "@/features/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/features/shared/ui/popover";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import type { IncidentTypeListItem } from "@/features/incidents/functions/list-incident-types";

type IncidentType = IncidentTypeListItem;

type IncidentTypeOption = {
  value: string;
  label: string;
  code: string;
};

type IncidentTypeGroup = {
  value: string;
  label: string;
  items: IncidentTypeOption[];
};

function compareIncidentCodes(a: string, b: string) {
  const aParts = a.split(".").map((part) => Number.parseInt(part, 10));
  const bParts = b.split(".").map((part) => Number.parseInt(part, 10));
  const length = Math.max(aParts.length, bParts.length);

  for (let i = 0; i < length; i++) {
    const aPart = aParts[i];
    const bPart = bParts[i];

    if (aPart == null) {
      return -1;
    }

    if (bPart == null) {
      return 1;
    }

    if (aPart !== bPart) {
      return aPart - bPart;
    }
  }

  return a.localeCompare(b);
}

function getRootType(type: IncidentType, typesByCode: Map<string, IncidentType>) {
  let current = type;

  while (current.parentCode) {
    const parent = typesByCode.get(current.parentCode);
    if (!parent) {
      break;
    }

    current = parent;
  }

  return current;
}

function buildIncidentTypeGroups(incidentTypes: IncidentType[]): IncidentTypeGroup[] {
  const typesByCode = new Map(incidentTypes.map((type) => [type.code, type]));
  const groupsByCode = new Map<string, IncidentTypeGroup>();

  for (const type of incidentTypes) {
    if (type.level <= 1) {
      continue;
    }

    const rootType = getRootType(type, typesByCode);
    const existingGroup = groupsByCode.get(rootType.code);

    if (existingGroup) {
      existingGroup.items.push({
        value: type.code,
        label: type.name,
        code: type.code
      });
      continue;
    }

    groupsByCode.set(rootType.code, {
      value: rootType.code,
      label: rootType.name,
      items: [
        {
          value: type.code,
          label: type.name,
          code: type.code
        }
      ]
    });
  }

  return Array.from(groupsByCode.values())
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => compareIncidentCodes(a.code, b.code))
    }))
    .sort((a, b) => compareIncidentCodes(a.value, b.value));
}

export function IncidentTypeFilterContent({
  incidentTypes,
  inputId = "incident-types-select",
  autoFocus = false,
  className,
  listClassName
}: {
  incidentTypes: IncidentType[];
  inputId?: string;
  autoFocus?: boolean;
  className?: string;
  listClassName?: string;
}) {
  const navigate = Route.useNavigate();
  const { incidentCodes } = Route.useSearch();
  const [query, setQuery] = useState("");

  const groupedItems = useMemo(() => buildIncidentTypeGroups(incidentTypes), [incidentTypes]);
  const optionsByCode = useMemo(
    () => new Map(groupedItems.flatMap((group) => group.items.map((item) => [item.value, item]))),
    [groupedItems]
  );

  const selectedSet = useMemo(() => new Set(incidentCodes ?? []), [incidentCodes]);

  const selectedItems = useMemo(
    () =>
      (incidentCodes ?? [])
        .map((code) => optionsByCode.get(code))
        .filter((item): item is IncidentTypeOption => item != null),
    [incidentCodes, optionsByCode]
  );

  const filteredGroups = useMemo(() => {
    const normalized = normalizeSearchText(query.trim());
    if (!normalized) return groupedItems;

    const results: IncidentTypeGroup[] = [];
    for (const group of groupedItems) {
      if (normalizeSearchText(group.label).includes(normalized)) {
        results.push(group);
        continue;
      }

      const matchingItems = group.items.filter(
        (item) =>
          normalizeSearchText(item.label).includes(normalized) ||
          item.code.toLowerCase().includes(normalized)
      );

      if (matchingItems.length > 0) {
        results.push({ ...group, items: matchingItems });
      }
    }

    return results;
  }, [query, groupedItems]);

  const filteredOptions = useMemo(
    () => filteredGroups.flatMap((group) => group.items),
    [filteredGroups]
  );
  const optionIndexes = useMemo(
    () => new Map(filteredOptions.map((item, index) => [item.value, index])),
    [filteredOptions]
  );

  const toggleCode = (code: string) => {
    void navigate({
      search: (prev) => {
        const current = prev.incidentCodes ?? [];
        const next = current.includes(code)
          ? current.filter((currentCode) => currentCode !== code)
          : [...current, code];
        return { ...prev, incidentCodes: next.length > 0 ? next : undefined };
      },
      replace: true,
      resetScroll: false
    });
  };

  const clearCodes = () => {
    void navigate({
      search: (prev) => ({ ...prev, incidentCodes: undefined }),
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
    itemCount: filteredOptions.length,
    onActivate: (index) => {
      const item = filteredOptions[index];
      if (item) toggleCode(item.value);
    },
    onEscape: () => setQuery("")
  });

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    resetActiveIndex();
  };

  const hasMatches = filteredGroups.length > 0;
  const listClasses = cn(
    "max-h-80 overflow-y-auto overscroll-contain border-t border-border/60",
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
            placeholder="Buscar tipo de incidente..."
            aria-label="Buscar tipos de incidente"
            className="h-9 w-full min-w-0 bg-transparent px-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground/75 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              aria-label="Limpiar búsqueda de tipos"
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
                onClick={() => toggleCode(item.value)}
                aria-label={`Quitar tipo de incidente ${item.label}`}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary/30 bg-primary/14 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/22">
                <span className="max-w-44 truncate">{item.label}</span>
                <XIcon
                  className="size-3 shrink-0 opacity-75"
                  aria-hidden="true"
                />
              </button>
            ))}
            {selectedItems.length > 1 && (
              <button
                type="button"
                onClick={clearCodes}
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
          aria-label="Tipos de incidente"
          aria-multiselectable="true"
          className={listClasses}>
          {filteredGroups.map((group) => (
            <div
              key={group.value}
              role="group"
              aria-label={group.label}>
              <div className="sticky top-0 z-10 border-b border-border/40 bg-popover/95 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase backdrop-blur-md">
                {group.label}
              </div>
              <div className="p-1.5">
                {group.items.map((item) => {
                  const selected = selectedSet.has(item.value);
                  const active = optionIndexes.get(item.value) === activeIndex;
                  return (
                    <button
                      key={item.value}
                      id={getOptionId(optionIndexes.get(item.value) ?? 0)}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => toggleCode(item.value)}
                      onMouseDown={(e) => e.preventDefault()}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors sm:py-1.5",
                        selected
                          ? "bg-primary/12 font-medium text-foreground hover:bg-primary/18"
                          : "text-foreground/90 hover:bg-accent/70",
                        active && "bg-accent/80"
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
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {item.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={listClasses}>
          <p className="py-6 text-center text-sm text-muted-foreground">
            No se encontraron tipos de incidente.
          </p>
        </div>
      )}
    </div>
  );
}

export function IncidentTypeFilterPopover({
  incidentTypes,
  inputId = "incident-types-select-desktop",
  triggerLabel = "Tipo",
  triggerClassName
}: {
  incidentTypes: IncidentType[];
  inputId?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const { incidentCodes } = Route.useSearch();
  const selectedCount = incidentCodes?.length ?? 0;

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
        className="w-[min(26rem,calc(100vw-2rem))]"
        sideOffset={8}>
        <IncidentTypeFilterContent
          autoFocus
          inputId={inputId}
          incidentTypes={incidentTypes}
        />
      </PopoverContent>
    </Popover>
  );
}
