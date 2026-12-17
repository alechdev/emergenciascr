import { QuestionIcon, WarningIcon } from "@phosphor-icons/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import {
  HighlightedIncidentCard,
  HighlightedIncidentCardSkeleton
} from "@/features/homepage/components/highlighted-incident-card";
import { highlightedIncidentsQueryOptions } from "@/features/homepage/functions/get-highlighted-incidents";
import { Popover, PopoverContent, PopoverTrigger } from "@/features/shared/ui/popover";
import { Tabs, TabsList, TabsTab } from "@/features/shared/ui/tabs";
import {
  ALLOWED_TIME_RANGE_VALUES,
  DEFAULT_TIME_RANGE,
  Route,
  TIME_RANGE_LABELS
} from "@/routes/_dashboard/index";

export function HighlightedIncidents() {
  const { highlightedTimeRange } = Route.useSearch();
  const selectedTimeRange = highlightedTimeRange ?? DEFAULT_TIME_RANGE;

  const { data, isLoading, isError } = useQuery({
    ...highlightedIncidentsQueryOptions({ timeRange: selectedTimeRange }),
    placeholderData: keepPreviousData,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000
  });

  const incidents = data ?? [];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight">Incidentes destacados</h2>
          <Popover>
            <PopoverTrigger
              aria-label="Información sobre incidentes destacados"
              className="text-muted-foreground transition-colors hover:text-foreground"
              delay={150}
              openOnHover>
              <QuestionIcon className="size-4" />
            </PopoverTrigger>
            <PopoverContent
              side="top"
              tooltipStyle>
              Incidentes a los que se despachó la mayor cantidad de estaciones y vehículos en el
              periodo seleccionado.
            </PopoverContent>
          </Popover>
        </div>

        <Tabs value={String(selectedTimeRange)}>
          <TabsList aria-label="Periodo de incidentes destacados">
            {ALLOWED_TIME_RANGE_VALUES.map((value) => (
              <TabsTab
                key={value}
                value={String(value)}
                nativeButton={false}
                render={
                  <Link
                    to="."
                    search={(prev) => ({
                      ...prev,
                      highlightedTimeRange: value === DEFAULT_TIME_RANGE ? undefined : value
                    })}
                    replace
                    resetScroll={false}
                  />
                }>
                {TIME_RANGE_LABELS[value]}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="relative">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading && incidents.length === 0
            ? [1, 2, 3, 4, 5, 6].map((key) => <HighlightedIncidentCardSkeleton key={key} />)
            : isError
              ? [1, 2, 3].map((key) => <HighlightedIncidentCardSkeleton key={key} />)
              : incidents.map((incident) => (
                  <HighlightedIncidentCard
                    key={incident.id}
                    incident={incident}
                  />
                ))}
        </div>

        {isError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-background/80 p-4 text-center text-sm text-muted-foreground backdrop-blur-sm">
            <WarningIcon className="size-6" />
            Ocurrió un error cargando los incidentes destacados
          </div>
        ) : null}
      </div>
    </section>
  );
}
