import { parseArgs } from "node:util";

import { createDatabase } from "../../src/client";
import { and, eq, gte, lt, sql } from "../../src/operators";
import {
  dispatchedStations,
  dispatchedVehicles,
  incidents,
  incidentSyncState
} from "../../src/schema";
import { assertDevDatabase, getConnectionString } from "./connection";
import {
  addMinutes,
  assertWithinFakeRange,
  buildLiveIncident,
  FAKE_DISPATCHED_STATION_ID_BASE,
  FAKE_DISPATCHED_VEHICLE_ID_BASE,
  FAKE_ID_LIMIT,
  FAKE_INCIDENT_ID_BASE,
  SEED_LOCK_KEY,
  vehicleDelays
} from "./generator";
import { mulberry32 } from "./random";
import { loadReference } from "./reference";

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    speed: { type: "string", default: "60" },
    interval: { type: "string", default: "5" },
    "max-open": { type: "string", default: "25" },
    seed: { type: "string", default: "42" },
    "allow-non-dev": { type: "boolean", default: false }
  },
  allowPositionals: false
});

const speed = Number(values.speed ?? 60);
const intervalSeconds = Number(values.interval ?? 5);
const maxOpen = Math.floor(Number(values["max-open"] ?? 25));
const seed = Math.floor(Number(values.seed ?? 42));
if (!Number.isFinite(speed) || speed <= 0) throw new Error("--speed must be greater than 0");
if (!Number.isFinite(intervalSeconds) || intervalSeconds < 1) {
  throw new Error("--interval must be at least 1 second");
}
if (!Number.isFinite(maxOpen) || maxOpen < 1) throw new Error("--max-open must be at least 1");

const connectionString = getConnectionString(values.url);
assertDevDatabase(connectionString, values["allow-non-dev"] === true);

const db = createDatabase(connectionString);
const reference = loadReference();
const rng = mulberry32(seed);

const lockClient = await db.$client.connect();
const lock = await lockClient.query<{ locked: boolean }>(
  "select pg_try_advisory_lock($1) as locked",
  [SEED_LOCK_KEY]
);
if (!lock.rows[0]?.locked) {
  lockClient.release();
  await db.$client.end();
  throw new Error("Another dev seed or fake generator is already running against this database.");
}

const fakeIncidentRange = and(
  gte(incidents.id, FAKE_INCIDENT_ID_BASE),
  lt(incidents.id, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT)
);

const [incidentMax] = await db
  .select({ value: sql<number>`coalesce(max(${incidents.id}), 0)::int` })
  .from(incidents)
  .where(fakeIncidentRange);
const [stationMax] = await db
  .select({ value: sql<number>`coalesce(max(${dispatchedStations.id}), 0)::int` })
  .from(dispatchedStations)
  .where(
    and(
      gte(dispatchedStations.id, FAKE_DISPATCHED_STATION_ID_BASE),
      lt(dispatchedStations.id, FAKE_DISPATCHED_STATION_ID_BASE + FAKE_ID_LIMIT)
    )
  );
const [vehicleMax] = await db
  .select({ value: sql<number>`coalesce(max(${dispatchedVehicles.id}), 0)::int` })
  .from(dispatchedVehicles)
  .where(
    and(
      gte(dispatchedVehicles.id, FAKE_DISPATCHED_VEHICLE_ID_BASE),
      lt(dispatchedVehicles.id, FAKE_DISPATCHED_VEHICLE_ID_BASE + FAKE_ID_LIMIT)
    )
  );

let nextIncidentId = Math.max(FAKE_INCIDENT_ID_BASE, Number(incidentMax?.value ?? 0) + 1);
let nextStationId = Math.max(FAKE_DISPATCHED_STATION_ID_BASE, Number(stationMax?.value ?? 0) + 1);
let nextVehicleId = Math.max(FAKE_DISPATCHED_VEHICLE_ID_BASE, Number(vehicleMax?.value ?? 0) + 1);

// Incidents that already existed when the generator started keep realistic
// timing; incidents it creates use the accelerated demo clock.
const liveIncidentIdStart = nextIncidentId;

let pending = 0;
let lastTick = Date.now();
let running = false;
let shuttingDown = false;
let currentTick: Promise<void> | null = null;

async function tick(): Promise<void> {
  const tickStartedAt = new Date();
  const elapsedSeconds = Math.max(0, (tickStartedAt.getTime() - lastTick) / 1_000);
  lastTick = tickStartedAt.getTime();
  pending = Math.min(20, pending + (150 / 86_400) * speed * elapsedSeconds);

  const open = await db.query.incidents.findMany({
    where: and(
      eq(incidents.isOpen, true),
      gte(incidents.id, FAKE_INCIDENT_ID_BASE),
      lt(incidents.id, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT)
    ),
    columns: {
      id: true,
      incidentTimestamp: true,
      controlledAt: true,
      allClearAt: true
    },
    with: {
      dispatchedVehicles: {
        columns: {
          id: true,
          dispatchedTime: true,
          arrivalTime: true,
          departureTime: true,
          baseReturnTime: true
        }
      }
    }
  });

  let closed = 0;
  let changed = 0;

  for (const incident of open) {
    const incidentPatch: Partial<typeof incidents.$inferInsert> = {};
    const incidentSpeed = incident.id >= liveIncidentIdStart ? speed : 1;
    let firstArrival: Date | null = null;
    let allReturned = incident.dispatchedVehicles.length > 0;
    let maxReturn = 0;
    let vehicleChanged = false;

    for (const vehicle of incident.dispatchedVehicles) {
      let dispatchedTime = vehicle.dispatchedTime;
      if (!dispatchedTime) {
        dispatchedTime = tickStartedAt;
        await db
          .update(dispatchedVehicles)
          .set({ dispatchedTime })
          .where(eq(dispatchedVehicles.id, vehicle.id));
        changed++;
        vehicleChanged = true;
      }

      const delays = vehicleDelays(incident.id, vehicle.id);
      const computedArrival = addMinutes(dispatchedTime, delays.responseMinutes / incidentSpeed);
      const arrivalAt = vehicle.arrivalTime ?? computedArrival;
      const computedDeparture = addMinutes(arrivalAt, delays.onSceneMinutes / incidentSpeed);
      const departureAt = vehicle.departureTime ?? computedDeparture;
      const computedReturn = addMinutes(departureAt, delays.returnMinutes / incidentSpeed);
      const returnAt = vehicle.baseReturnTime ?? computedReturn;

      const vehiclePatch: Partial<typeof dispatchedVehicles.$inferInsert> = {};
      if (!vehicle.arrivalTime && tickStartedAt >= arrivalAt) {
        vehiclePatch.arrivalTime = arrivalAt;
      }
      if (!vehicle.departureTime && tickStartedAt >= departureAt) {
        vehiclePatch.departureTime = departureAt;
      }
      if (!vehicle.baseReturnTime && tickStartedAt >= returnAt) {
        vehiclePatch.baseReturnTime = returnAt;
      }
      if (Object.keys(vehiclePatch).length > 0) {
        await db
          .update(dispatchedVehicles)
          .set(vehiclePatch)
          .where(eq(dispatchedVehicles.id, vehicle.id));
        changed++;
        vehicleChanged = true;
      }

      const arrival = vehicle.arrivalTime ?? vehiclePatch.arrivalTime ?? null;
      if (arrival && (!firstArrival || arrival < firstArrival)) firstArrival = arrival;

      const baseReturn = vehicle.baseReturnTime ?? vehiclePatch.baseReturnTime ?? null;
      if (!baseReturn) {
        allReturned = false;
      } else {
        maxReturn = Math.max(maxReturn, baseReturn.getTime());
      }
    }

    if (!incident.controlledAt && firstArrival) {
      const controlledAt = addMinutes(firstArrival, 1 / incidentSpeed);
      if (tickStartedAt >= controlledAt) {
        incidentPatch.controlledAt = controlledAt;
      }
    }

    if (allReturned && tickStartedAt.getTime() >= maxReturn + 30_000) {
      incidentPatch.isOpen = false;
      incidentPatch.closedAt = tickStartedAt;
      incidentPatch.closedAtSource = "observed";
      incidentPatch.allClearAt = incident.allClearAt ?? tickStartedAt;
    }

    if (Object.keys(incidentPatch).length > 0 || vehicleChanged) {
      incidentPatch.modifiedAt = tickStartedAt;
      await db.update(incidents).set(incidentPatch).where(eq(incidents.id, incident.id));
      changed++;
      if (incidentPatch.isOpen === false) {
        closed++;
        await db
          .update(incidentSyncState)
          .set({
            phase: "done",
            nextPollAt: null,
            lastPolledAt: tickStartedAt,
            upstreamClosedAt: tickStartedAt
          })
          .where(eq(incidentSyncState.incidentId, incident.id));
      }
    }
  }

  let openCount = open.length - closed;
  let created = 0;
  const shouldBootstrap = open.length === 0 && openCount === 0;

  while ((pending >= 1 || shouldBootstrap) && openCount + created < maxOpen) {
    const id = assertWithinFakeRange(nextIncidentId++, FAKE_INCIDENT_ID_BASE, "incident");
    const built = buildLiveIncident({
      id,
      consecutive: id - FAKE_INCIDENT_ID_BASE,
      now: tickStartedAt,
      reference,
      rng,
      allocateStationId: () =>
        assertWithinFakeRange(
          nextStationId++,
          FAKE_DISPATCHED_STATION_ID_BASE,
          "dispatched station"
        ),
      allocateVehicleId: () =>
        assertWithinFakeRange(
          nextVehicleId++,
          FAKE_DISPATCHED_VEHICLE_ID_BASE,
          "dispatched vehicle"
        )
    });

    await db.transaction(async (tx) => {
      await tx.insert(incidents).values(built.incident);
      if (built.stations.length > 0) {
        await tx.insert(dispatchedStations).values(built.stations);
      }
      if (built.vehicles.length > 0) {
        await tx.insert(dispatchedVehicles).values(built.vehicles);
      }
      await tx.insert(incidentSyncState).values(built.syncState);
    });

    created++;
    pending = Math.max(0, pending - 1);
    if (shouldBootstrap) break;
  }
  openCount += created;

  if (created > 0 || closed > 0) {
    console.info(
      `${tickStartedAt.toISOString()} open=${openCount} created=${created} closed=${closed} changed=${changed}`
    );
  }
}

function runTick(): void {
  if (running || shuttingDown) return;
  running = true;
  currentTick = tick()
    .catch((error: unknown) => {
      console.error("fake SIGAE tick failed", error);
    })
    .finally(() => {
      running = false;
      currentTick = null;
    });
}

function schedule(): void {
  const timer = setInterval(runTick, intervalSeconds * 1_000);
  runTick();

  process.on("SIGINT", () => void shutdown("SIGINT", timer));
  process.on("SIGTERM", () => void shutdown("SIGTERM", timer));
}

async function shutdown(signal: string, timer: ReturnType<typeof setInterval>): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Stopping fake SIGAE generator (${signal})...`);
  clearInterval(timer);
  await currentTick;
  try {
    await lockClient.query("select pg_advisory_unlock($1)", [SEED_LOCK_KEY]);
  } catch (error) {
    console.error("failed to release advisory lock", error);
  } finally {
    lockClient.release();
  }
  await db.$client.end();
  process.exit(0);
}

async function countOpen(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(incidents)
    .where(
      and(
        eq(incidents.isOpen, true),
        gte(incidents.id, FAKE_INCIDENT_ID_BASE),
        lt(incidents.id, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT)
      )
    );
  return Number(row?.count ?? 0);
}

console.info(
  `Fake SIGAE generator started: speed=${speed}x interval=${intervalSeconds}s maxOpen=${maxOpen}`
);
console.info(`Open fake incidents at start: ${await countOpen()}`);
schedule();
