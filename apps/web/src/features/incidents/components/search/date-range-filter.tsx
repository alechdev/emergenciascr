import { getCostaRicaCalendarToday } from "@emergenciascr/lib/costa-rica-time";
import { CalendarBlankIcon, CaretDownIcon, XIcon } from "@phosphor-icons/react";
import {
  endOfMonth,
  endOfYear,
  format,
  startOfMonth,
  startOfYear,
  subDays,
  subMonths,
  subYears
} from "date-fns";
import { es } from "date-fns/locale";
import { useEffect, useMemo, useState } from "react";

import {
  DEFAULT_INCIDENTS_RANGE_DAYS,
  fromIncidentsSearchDate,
  getDefaultIncidentsDateRange,
  toIncidentsSearchRange
} from "@/features/incidents/lib/date-range";
import { Button } from "@/features/shared/ui/button";
import { Calendar } from "@/features/shared/ui/calendar";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger
} from "@/features/shared/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/features/shared/ui/popover";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import type { DateRange } from "react-day-picker";

type DatePreset = {
  label: string;
  range: DateRange;
};

function toSelectedRange(
  start?: string,
  end?: string,
  fallbackRange?: DateRange
): DateRange | undefined {
  const from = fromIncidentsSearchDate(start);
  const to = fromIncidentsSearchDate(end);

  if (!from && !to) {
    return fallbackRange;
  }

  return {
    from: from ?? to,
    to: to ?? from
  };
}

/** Only a complete range is committed; an in-progress selection stays out of the URL. */
function toSearchRange(range?: DateRange): { start?: string; end?: string } {
  if (!range?.from || !range.to) {
    return {};
  }

  return toIncidentsSearchRange(range.from, range.to);
}

function formatDesktopRangeLabel(range: DateRange) {
  const from = range.from;
  const to = range.to ?? range.from;

  if (!from || !to) {
    return "Fechas";
  }

  if (from.getFullYear() !== to.getFullYear()) {
    return `${format(from, "dd/MM/yyyy")} - ${format(to, "dd/MM/yyyy")}`;
  }

  if (from.toDateString() === to.toDateString()) {
    return format(from, "dd 'de' MMMM", { locale: es });
  }

  return `${format(from, "dd 'de' MMMM", { locale: es })} - ${format(to, "dd MMMM", { locale: es })}`;
}

function getDesktopTriggerLabel(start?: string, end?: string) {
  const defaultRange = getDefaultIncidentsDateRange();
  const selected = toSelectedRange(start, end, defaultRange);
  const from = selected?.from;
  const to = selected?.to;

  if (!from || !to) {
    return "Fechas";
  }

  return formatDesktopRangeLabel(selected);
}

function getPresets(today: Date): DatePreset[] {
  return [
    {
      label: "Hoy",
      range: {
        from: today,
        to: today
      }
    },
    {
      label: "Ayer",
      range: {
        from: subDays(today, 1),
        to: subDays(today, 1)
      }
    },
    {
      label: `Últimos ${DEFAULT_INCIDENTS_RANGE_DAYS} días`,
      range: getDefaultIncidentsDateRange(today)
    },
    {
      label: "Últimos 30 días",
      range: {
        from: subDays(today, 29),
        to: today
      }
    },
    {
      label: "Mes actual",
      range: {
        from: startOfMonth(today),
        to: today
      }
    },
    {
      label: "Mes pasado",
      range: {
        from: startOfMonth(subMonths(today, 1)),
        to: endOfMonth(subMonths(today, 1))
      }
    },
    {
      label: "Año actual",
      range: {
        from: startOfYear(today),
        to: today
      }
    },
    {
      label: "Año pasado",
      range: {
        from: startOfYear(subYears(today, 1)),
        to: endOfYear(subYears(today, 1))
      }
    }
  ];
}

function findMatchingPreset(
  presets: DatePreset[],
  selectedRange?: DateRange
): DatePreset | undefined {
  const current = toSearchRange(selectedRange);
  if (!current.start || !current.end) {
    return undefined;
  }

  return presets.find((preset) => {
    const presetSearch = toSearchRange(preset.range);
    return presetSearch.start === current.start && presetSearch.end === current.end;
  });
}

function formatMobileCustomRangeLabel(range?: DateRange): string {
  const from = range?.from;
  const to = range?.to ?? range?.from;

  if (!from || !to) {
    return "Fechas";
  }

  if (from.getFullYear() !== to.getFullYear()) {
    return `${format(from, "dd/MM/yy")}–${format(to, "dd/MM/yy")}`;
  }

  if (from.toDateString() === to.toDateString()) {
    return format(from, "d MMM", { locale: es });
  }

  if (from.getMonth() === to.getMonth()) {
    return `${format(from, "d")}–${format(to, "d MMM", { locale: es })}`;
  }

  return `${format(from, "d MMM", { locale: es })}–${format(to, "d MMM", { locale: es })}`;
}

function useIncidentRangeSelection() {
  const navigate = Route.useNavigate();
  const { start, end } = Route.useSearch();
  const today = getCostaRicaCalendarToday();
  const defaultRange = getDefaultIncidentsDateRange(today);
  const committedRange = toSelectedRange(start, end, defaultRange);
  const [draftRange, setDraftRange] = useState<DateRange | undefined>();
  const [month, setMonth] = useState<Date>(committedRange?.to ?? committedRange?.from ?? today);

  // A committed range from the URL (presets, back/forward, reset) replaces any draft in progress.
  useEffect(() => {
    setDraftRange(undefined);
  }, [start, end]);

  const commitRange = (
    nextRange?: DateRange,
    nextMonth: Date = nextRange?.to ?? nextRange?.from ?? today
  ) => {
    setMonth(nextMonth);
    setDraftRange(undefined);

    const nextSearchRange = toSearchRange(nextRange);

    void navigate({
      search: (prev) => ({
        ...prev,
        start: nextSearchRange.start,
        end: nextSearchRange.end
      }),
      replace: true,
      resetScroll: false
    });
  };

  /** Starts a new draft on the first click and commits once the second endpoint is picked. */
  const selectRange = (triggerDate: Date) => {
    const draftFrom = draftRange?.from;

    setMonth(triggerDate);

    if (!draftFrom) {
      setDraftRange({ from: triggerDate });
      return;
    }

    commitRange(
      triggerDate < draftFrom
        ? { from: triggerDate, to: draftFrom }
        : { from: draftFrom, to: triggerDate },
      triggerDate
    );
  };

  return {
    commitRange,
    month,
    selectedRange: draftRange ?? committedRange,
    selectRange,
    setMonth,
    today
  };
}

export function DateRangeCalendar({ className }: { className?: string }) {
  const { month, selectedRange, selectRange, setMonth, today } = useIncidentRangeSelection();

  return (
    <Calendar
      className={cn("w-full", className)}
      disabled={[{ after: today }]}
      mode="range"
      month={month}
      onMonthChange={setMonth}
      onSelect={(_range, triggerDate) => selectRange(triggerDate)}
      selected={selectedRange}
    />
  );
}

export function DateRangeFilterMenu({
  onSelectCustom,
  triggerClassName
}: {
  onSelectCustom: () => void;
  triggerClassName?: string;
}) {
  const navigate = Route.useNavigate();
  const { start, end } = Route.useSearch();
  const today = getCostaRicaCalendarToday();
  const defaultRange = getDefaultIncidentsDateRange(today);
  const hasCustomDates = Boolean(start || end);
  const selectedRange = toSelectedRange(start, end, defaultRange);
  const presets = useMemo(() => getPresets(today), [today]);
  const matchedPreset = useMemo(
    () => findMatchingPreset(presets, selectedRange),
    [presets, selectedRange]
  );

  const triggerLabel = !hasCustomDates
    ? "Fechas"
    : (matchedPreset?.label ?? formatMobileCustomRangeLabel(selectedRange));

  const applySearchRange = (nextRange?: DateRange) => {
    const nextSearchRange = toSearchRange(nextRange);

    void navigate({
      search: (prev) => ({
        ...prev,
        start: nextSearchRange.start,
        end: nextSearchRange.end
      }),
      replace: true,
      resetScroll: false
    });
  };

  const handlePresetChange = (value: string) => {
    const preset = presets.find((item) => item.label === value);
    if (!preset) return;
    applySearchRange(preset.range);
  };

  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            className={triggerClassName}
          />
        }>
        <CalendarBlankIcon
          className="size-3.5"
          aria-hidden="true"
        />
        <span>{triggerLabel}</span>
        <CaretDownIcon
          className="size-3 opacity-70"
          aria-hidden="true"
        />
      </MenuTrigger>
      <MenuPopup
        align="start"
        sideOffset={6}
        className="min-w-52 rounded-xl border-border/80 bg-popover/95 shadow-(--shadow-tactile-surface) backdrop-blur-xl">
        <MenuRadioGroup
          value={matchedPreset?.label ?? ""}
          onValueChange={handlePresetChange}>
          {presets.map((preset) => (
            <MenuRadioItem
              key={preset.label}
              value={preset.label}>
              {preset.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>

        <MenuSeparator />

        <MenuItem onClick={onSelectCustom}>
          <CalendarBlankIcon
            className="size-4"
            aria-hidden="true"
          />
          <span>Rango personalizado…</span>
        </MenuItem>

        {hasCustomDates && (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => applySearchRange(undefined)}>
              <XIcon
                className="size-4"
                aria-hidden="true"
              />
              <span>Limpiar fechas</span>
            </MenuItem>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

export function DateRangeFilterContent({ className }: { className?: string }) {
  const { commitRange, month, selectedRange, selectRange, setMonth, today } =
    useIncidentRangeSelection();
  const presets = useMemo(() => getPresets(today), [today]);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="rounded-md border">
        <div className="flex max-md:flex-col">
          <div className="relative py-4 max-md:order-1 max-md:border-t md:w-40">
            <div className="h-full md:border-e">
              <div className="flex flex-col gap-1 px-2">
                {presets.map((preset) => (
                  <Button
                    key={preset.label}
                    className="w-full justify-start"
                    size="sm"
                    variant="ghost"
                    onClick={() => commitRange(preset.range)}>
                    {preset.label}
                  </Button>
                ))}

                <div className="mt-1 border-t pt-1">
                  <Button
                    className="w-full justify-start"
                    size="sm"
                    variant="ghost"
                    onClick={() => commitRange(undefined)}>
                    Reestablecer
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <Calendar
            className="w-full p-2 md:w-fit"
            disabled={[{ after: today }]}
            mode="range"
            month={month}
            onMonthChange={setMonth}
            onSelect={(_range, triggerDate) => selectRange(triggerDate)}
            selected={selectedRange}
          />
        </div>
      </div>
    </div>
  );
}

export function DateRangeFilterPopover({
  triggerLabel,
  triggerClassName
}: {
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const { start, end } = Route.useSearch();
  const label = triggerLabel ?? getDesktopTriggerLabel(start, end);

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
        <span>{label}</span>
        <CaretDownIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        noPadding
        className="w-fit max-w-[calc(100vw-2rem)] p-0 max-md:w-[calc(100vw-2rem)]"
        positionerClassName="w-fit max-md:w-[calc(100vw-2rem)]"
        sideOffset={8}>
        <DateRangeFilterContent className="w-fit max-md:w-full" />
      </PopoverContent>
    </Popover>
  );
}
