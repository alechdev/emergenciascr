import { ArrowsDownUpIcon, MagnifyingGlassIcon, SpinnerIcon, XIcon } from "@phosphor-icons/react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { MobilePageHeader } from "@/features/shared/layout/mobile-page-header";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { Button } from "@/features/shared/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/features/shared/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/features/shared/ui/input-group";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue
} from "@/features/shared/ui/select";
import { Tabs, TabsList, TabsTab } from "@/features/shared/ui/tabs";
import { StationCard, StationCardSkeleton } from "@/features/stations/components/station-card";
import { stationsInfiniteListQueryOptions } from "@/features/stations/functions/list-stations";
import { buildCollectionPageJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

import type {
  StationListItem,
  StationsListSort
} from "@/features/stations/functions/list-stations";

const title = "Estaciones de Bomberos de Costa Rica | Emergencias CR";
const description =
  "Consulta las estaciones del Cuerpo de Bomberos de Costa Rica: ubicación, código, unidades asignadas y actividad reciente.";

const STATIONS_PER_PAGE = 12;

type StationStatus = "all" | "operative" | "non-operative";
type StationSort = "name-asc" | "name-desc" | "key-asc" | "key-desc";

const DEFAULT_SEARCH = {
  q: undefined,
  status: "operative",
  sort: "key-asc"
} as const;

export const Route = createFileRoute("/_dashboard/estaciones/")({
  head: () => {
    const stationsUrl = `${SITE_URL}/estaciones`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: stationsUrl },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:url", content: stationsUrl }
      ],
      links: [{ rel: "canonical", href: stationsUrl }]
    };
  },
  validateSearch: z.object({
    q: z.string().optional().catch(undefined),
    status: z.enum(["all", "operative", "non-operative"]).catch("operative"),
    sort: z.enum(["name-asc", "name-desc", "key-asc", "key-desc"]).catch("key-asc")
  }),
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH)]
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureInfiniteQueryData(
      stationsInfiniteListQueryOptions({
        limit: STATIONS_PER_PAGE,
        operative: statusToOperative(deps.status),
        q: deps.q,
        sort: sortToTuple(deps.sort)
      })
    );
  },
  component: Page
});

function statusToOperative(status: StationStatus): boolean | undefined {
  if (status === "operative") return true;
  if (status === "non-operative") return false;
  return undefined;
}

const STATUS_OPTIONS = [
  { value: "operative", label: "Operativas" },
  { value: "non-operative", label: "No operativas" },
  { value: "all", label: "Todas" }
] as const;

const SORT_OPTIONS = [
  { value: "key-asc", label: "Código (A-Z)" },
  { value: "key-desc", label: "Código (Z-A)" },
  { value: "name-asc", label: "Nombre (A-Z)" },
  { value: "name-desc", label: "Nombre (Z-A)" }
] as const;

function sortToTuple(sort: StationSort): StationsListSort {
  const [field, direction] = sort.split("-") as ["name" | "key", "asc" | "desc"];
  return [field === "key" ? "stationKey" : "name", direction];
}

function formatResultSummary(total: number, status: StationStatus, query?: string): string {
  const trimmedQuery = query?.trim();
  const singular = total === 1;

  if (trimmedQuery) {
    return `${total} ${singular ? "resultado" : "resultados"} para «${trimmedQuery}»`;
  }

  if (status === "operative") {
    return `${total} ${singular ? "estación operativa" : "estaciones operativas"}`;
  }

  if (status === "non-operative") {
    return `${total} ${singular ? "estación no operativa" : "estaciones no operativas"}`;
  }

  return `${total} ${singular ? "estación" : "estaciones"}`;
}

function Page() {
  const { q, status, sort } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [searchInputValue, setSearchInputValue] = useState(q || "");
  const [isToolbarStuck, setIsToolbarStuck] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const toolbarSentinelRef = useRef<HTMLDivElement | null>(null);

  const operative = statusToOperative(status);
  const sortTuple = sortToTuple(sort);
  const {
    data,
    isPending,
    isFetching,
    isFetchingNextPage,
    isPlaceholderData,
    hasNextPage,
    fetchNextPage
  } = useInfiniteQuery({
    ...stationsInfiniteListQueryOptions({
      limit: STATIONS_PER_PAGE,
      operative,
      q,
      sort: sortTuple
    }),
    placeholderData: keepPreviousData
  });

  useEffect(() => {
    setSearchInputValue(q || "");
  }, [q]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const sentinel = toolbarSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        setIsToolbarStuck(!(entries[0]?.isIntersecting ?? true));
      },
      { rootMargin: "-68px 0px 0px 0px", threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage || isFetchingNextPage || isPlaceholderData) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { rootMargin: "300px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isPlaceholderData]);

  const handleSearchChange = (value: string) => {
    setSearchInputValue(value);

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      void navigate({
        search: (prev) => ({ ...prev, q: value.trim() || undefined }),
        replace: true,
        resetScroll: false
      });
    }, 300);
  };

  const handleClearSearch = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    setSearchInputValue("");
    void navigate({
      search: (prev) => ({ ...prev, q: undefined }),
      replace: true,
      resetScroll: false
    });
  };

  const handleStatusChange = (newStatus: StationStatus) => {
    void navigate({
      search: (prev) => ({ ...prev, status: newStatus }),
      replace: true,
      resetScroll: false
    });
  };

  const handleSortChange = (newSort: StationSort) => {
    void navigate({
      search: (prev) => ({ ...prev, sort: newSort }),
      replace: true,
      resetScroll: false
    });
  };

  const handleResetFilters = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    setSearchInputValue("");
    void navigate({
      search: (prev) => ({
        ...prev,
        q: undefined,
        status: DEFAULT_SEARCH.status
      }),
      replace: true,
      resetScroll: false
    });
  };

  const total = data?.pages[0]?.meta.total ?? 0;
  const stations = data?.pages.flatMap((p) => p.data) ?? [];
  const hasActiveFilters = Boolean(q?.trim()) || status !== DEFAULT_SEARCH.status;

  const showSkeleton = isPending;
  const showEmptyState = !isPending && !isPlaceholderData && stations.length === 0;
  const isUpdatingQuery = isPlaceholderData && isFetching;

  return (
    <div className="flex flex-col gap-6 pt-2 sm:pt-0">
      <MobilePageHeader title="Estaciones" />
      <JsonLdScript
        data={buildCollectionPageJsonLd({
          name: title,
          description,
          url: `${SITE_URL}/estaciones`
        })}
      />

      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Estaciones de Bomberos
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          Consulta ubicación, unidades y actividad reciente de cada estación del país.
        </p>
      </header>

      <section
        aria-label="Directorio de estaciones"
        className="flex flex-col gap-4">
        <div
          ref={toolbarSentinelRef}
          aria-hidden="true"
          className="pointer-events-none -mb-4 h-px w-full"
        />
        <div
          className={cn(
            "flex flex-col gap-3 transition-[background-color,border-color,box-shadow] duration-200 lg:sticky lg:top-[calc(var(--app-header-height)+0.75rem)] lg:z-30 lg:-mx-3 lg:flex-row lg:items-center lg:justify-between lg:rounded-2xl lg:border lg:px-3 lg:py-2.5",
            isToolbarStuck
              ? "lg:border-border/70 lg:bg-card/85 lg:shadow-lg lg:backdrop-blur-xl lg:backdrop-saturate-150"
              : "lg:border-transparent lg:bg-transparent lg:shadow-none"
          )}>
          <Tabs
            value={status}
            onValueChange={(value) => handleStatusChange(value as StationStatus)}
            className="w-full lg:w-auto">
            <TabsList
              aria-label="Filtrar por estado"
              className="w-full lg:w-fit">
              {STATUS_OPTIONS.map(({ value, label }) => (
                <TabsTab
                  key={value}
                  value={value}>
                  {label}
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <InputGroup className="w-full sm:w-64 lg:w-72">
              <InputGroupAddon align="inline-start">
                <MagnifyingGlassIcon
                  className="text-muted-foreground"
                  weight="bold"
                />
              </InputGroupAddon>
              <InputGroupInput
                aria-label="Buscar estaciones"
                className="[&::-webkit-search-cancel-button]:hidden"
                placeholder="Buscar por nombre o código..."
                type="search"
                value={searchInputValue}
                onChange={(e) => handleSearchChange(e.target.value)}
              />
              {searchInputValue ? (
                <InputGroupAddon align="inline-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={handleClearSearch}>
                    <XIcon weight="bold" />
                  </Button>
                </InputGroupAddon>
              ) : null}
            </InputGroup>

            <Select
              value={sort}
              items={SORT_OPTIONS}
              onValueChange={(value) => handleSortChange(value as StationSort)}>
              <SelectTrigger
                aria-label="Ordenar estaciones"
                className="w-full sm:w-44">
                <ArrowsDownUpIcon className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Ordenar por" />
              </SelectTrigger>
              <SelectPopup>
                {SORT_OPTIONS.map(({ value, label }) => (
                  <SelectItem
                    key={value}
                    value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        </div>

        {!showSkeleton ? (
          <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 tabular-nums">
              <span>{formatResultSummary(total, status, q)}</span>
              {isUpdatingQuery ? <SpinnerIcon className="size-3.5 animate-spin" /> : null}
            </div>
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={handleResetFilters}>
                Limpiar filtros
              </Button>
            ) : null}
          </div>
        ) : null}

        {showSkeleton ? (
          <StationsListSkeleton />
        ) : showEmptyState ? (
          <StationsEmptyState
            query={q}
            status={status}
            onSearchAll={() => handleStatusChange("all")}
            onReset={handleResetFilters}
          />
        ) : (
          <>
            <StationsList
              stations={stations}
              isUpdating={isUpdatingQuery}
            />
            {hasNextPage ? (
              <div
                ref={loadMoreRef}
                role="status"
                aria-label="Cargando más estaciones"
                className="flex h-12 items-center justify-center">
                {isFetchingNextPage ? (
                  <SpinnerIcon className="size-5 animate-spin text-muted-foreground" />
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function StationsList({
  stations,
  isUpdating
}: {
  stations: StationListItem[];
  isUpdating: boolean;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 transition-opacity duration-150 sm:grid-cols-2 lg:grid-cols-3",
        isUpdating && "opacity-60"
      )}>
      {stations.map((station) => (
        <StationCard
          key={station.stationKey}
          station={station}
        />
      ))}
    </div>
  );
}

function StationsEmptyState({
  query,
  status,
  onSearchAll,
  onReset
}: {
  query?: string;
  status: StationStatus;
  onSearchAll: () => void;
  onReset: () => void;
}) {
  const trimmedQuery = query?.trim();
  const canBroadenScope = Boolean(trimmedQuery) && status !== "all";

  return (
    <Empty className="rounded-2xl border border-dashed bg-muted/30">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <MagnifyingGlassIcon />
        </EmptyMedia>
        <EmptyTitle>No se encontraron estaciones</EmptyTitle>
        <EmptyDescription>
          {trimmedQuery
            ? canBroadenScope
              ? `No hay estaciones ${status === "operative" ? "operativas" : "no operativas"} que coincidan con «${trimmedQuery}».`
              : `No hay resultados para «${trimmedQuery}».`
            : "No hay estaciones disponibles con el filtro actual."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center gap-2">
        {canBroadenScope ? (
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onSearchAll}>
            Buscar en todas
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onReset}>
          Limpiar filtros
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function StationsListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: STATIONS_PER_PAGE }).map((_, i) => (
        <StationCardSkeleton key={i} />
      ))}
    </div>
  );
}
