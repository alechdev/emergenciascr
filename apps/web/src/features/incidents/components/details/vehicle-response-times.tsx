import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import { isKnownDate } from "@emergenciascr/lib/missing-date";
import { ChartBarHorizontalIcon, TableIcon } from "@phosphor-icons/react";

import { SectionHeading } from "@/features/incidents/components/details/section-heading";
import { EChartsBarChart, type ChartConfig } from "@/features/shared/ui/echarts/bar-chart";
import { Skeleton } from "@/features/shared/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/features/shared/ui/table";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/features/shared/ui/tabs";
import { Route } from "@/routes/_dashboard/incidentes/$slug";

const chartConfig = {
  responseTime: {
    label: "Tiempo de respuesta",
    color: "var(--chart-1)"
  },
  onSceneTime: {
    label: "Tiempo en escena",
    color: "var(--chart-2)"
  },
  returnTime: {
    label: "Tiempo de regreso",
    color: "var(--chart-3)"
  }
} satisfies ChartConfig;

function formatSecondsToHMS(seconds: number): string {
  if (seconds <= 0) return "0s";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

  return parts.join(" ");
}

function formatTime(dateString: string | null): string {
  if (!isKnownDate(dateString)) return "N/A";
  return formatCostaRicaDate(dateString, "paddedTime");
}

export function VehicleResponseTimes() {
  const { responseTimes } = Route.useLoaderData();

  const vehicles = responseTimes;
  const timeData = vehicles
    .filter((v) => v.totalTimeSeconds > 0)
    .sort((a, b) => a.totalTimeSeconds - b.totalTimeSeconds);

  if (timeData.length === 0) {
    return (
      <section aria-labelledby="tiempos">
        <SectionHeading
          id="tiempos"
          title="Tiempos de respuesta"
        />
        <p className="mt-4 text-sm text-muted-foreground">No hay datos de tiempo disponibles.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="tiempos">
      <SectionHeading
        id="tiempos"
        title="Tiempos de respuesta"
      />
      <Tabs
        defaultValue="chart"
        className="mt-4 w-full">
        <TabsList
          variant="underline"
          className="h-auto">
          <TabsTab
            value="chart"
            className="border-none"
            aria-label="Ver gráfico">
            <ChartBarHorizontalIcon
              className="size-4"
              aria-hidden="true"
            />
            Gráfico
          </TabsTab>
          <TabsTab
            value="table"
            className="border-none"
            aria-label="Ver tabla">
            <TableIcon
              className="size-4"
              aria-hidden="true"
            />
            Tabla
          </TabsTab>
        </TabsList>

        <TabsPanel value="chart">
          <VehicleResponseTimeChart vehicles={timeData} />
        </TabsPanel>

        <TabsPanel value="table">
          <VehicleResponseTimeTable vehicles={vehicles} />
        </TabsPanel>
      </Tabs>
    </section>
  );
}

type VehicleTimeData = ReturnType<typeof Route.useLoaderData>["responseTimes"][number];

function VehicleResponseTimeChart({ vehicles }: { vehicles: VehicleTimeData[] }) {
  const chartData = vehicles.map((v) => ({
    vehicle: `${v.vehicle}${v.station ? ` (${v.station})` : ""}`,
    shortVehicle: v.vehicle,
    responseTime: v.responseTimeSeconds,
    onSceneTime: v.onSceneTimeSeconds,
    returnTime: v.returnTimeSeconds
  }));

  const chartHeight = Math.max(180, 110 + chartData.length * 40);

  return (
    <div style={{ height: chartHeight }}>
      <EChartsBarChart
        data={chartData}
        config={chartConfig}
        layout="horizontal"
        stackType="stacked"
        barRadius={4}
        className="h-full w-full">
        <EChartsBarChart.YAxis
          dataKey="vehicle"
          hideDots
          tickFormatter={(value) => {
            const unit = value.split(" (")[0] ?? value;
            return unit.length > 8 ? `${unit.slice(0, 8)}…` : unit;
          }}
        />
        <EChartsBarChart.XAxis
          hideDots
          tickFormatter={(value) => formatSecondsToHMS(Number(value))}
        />
        <EChartsBarChart.Tooltip
          variant="glassy"
          showTotal
          valueFormatter={formatSecondsToHMS}
        />
        <EChartsBarChart.Legend
          align="center"
          verticalAlign="bottom"
        />
        <EChartsBarChart.Bar dataKey="responseTime" />
        <EChartsBarChart.Bar dataKey="onSceneTime" />
        <EChartsBarChart.Bar dataKey="returnTime" />
      </EChartsBarChart>
    </div>
  );
}

function VehicleResponseTimeTable({ vehicles }: { vehicles: VehicleTimeData[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Vehículo</TableHead>
          <TableHead>Estación</TableHead>
          <TableHead>Despacho</TableHead>
          <TableHead>Llegada</TableHead>
          <TableHead>Retiro</TableHead>
          <TableHead>Tiempo de respuesta</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {vehicles.map((vehicle) => (
          <TableRow key={vehicle.id}>
            <TableCell>{vehicle.vehicle}</TableCell>
            <TableCell>{vehicle.station}</TableCell>
            <TableCell>{formatTime(vehicle.dispatchedTime)}</TableCell>
            <TableCell>{formatTime(vehicle.arrivalTime)}</TableCell>
            <TableCell>{formatTime(vehicle.departureTime)}</TableCell>
            <TableCell>
              {vehicle.responseTimeSeconds > 0
                ? formatSecondsToHMS(vehicle.responseTimeSeconds)
                : "N/A"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function VehicleResponseTimesSkeleton() {
  return (
    <section>
      <Skeleton className="mb-4 h-7 w-56" />
      <div className="flex gap-4 border-b pb-2">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-20" />
      </div>
      <div className="mt-4 space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-2 flex-1" />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-center gap-6">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-28" />
      </div>
    </section>
  );
}

export default VehicleResponseTimes;
