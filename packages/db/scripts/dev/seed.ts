import { startOfCostaRicaDay } from "@emergenciascr/lib/costa-rica-time";
import { parseArgs } from "node:util";

import { createDatabase, type Database } from "../../src/client";
import { migrateDatabase } from "../../src/migrate";
import { and, gte, lt, sql } from "../../src/operators";
import {
  cantons,
  dispatchedStations,
  dispatchedVehicles,
  districts,
  incidentChanges,
  incidents,
  incidentSyncState,
  incidentTypes,
  provinces,
  sigaeSnapshots,
  stations,
  syncAnomalies,
  vehicleDisponibility,
  vehicles
} from "../../src/schema";
import { conflictUpdateSetAllColumns } from "../../src/utils";
import { assertDevDatabase, chunk, getConnectionString } from "./connection";
import {
  assertWithinFakeRange,
  buildClosedIncident,
  buildOpenIncident,
  dailyIncidentCount,
  FAKE_DISPATCHED_STATION_ID_BASE,
  FAKE_DISPATCHED_VEHICLE_ID_BASE,
  FAKE_ID_LIMIT,
  FAKE_INCIDENT_ID_BASE,
  incidentTimestampForDay,
  SEED_LOCK_KEY
} from "./generator";
import { mulberry32 } from "./random";
import { loadReference, type ReferenceData } from "./reference";

import type { AnyColumn } from "drizzle-orm";

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    days: { type: "string", default: "365" },
    seed: { type: "string", default: "42" },
    open: { type: "string", default: "8" },
    reset: { type: "boolean", default: false },
    "skip-reference": { type: "boolean", default: false },
    "skip-history": { type: "boolean", default: false },
    "skip-migrate": { type: "boolean", default: false },
    "allow-non-dev": { type: "boolean", default: false }
  },
  allowPositionals: false
});

function numberOption(value: string | undefined, name: string, fallback: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`--${name} must be a non-negative number`);
  }
  return parsed;
}

const days = Math.floor(numberOption(values.days, "days", 365));
const seed = Math.floor(numberOption(values.seed, "seed", 42));
const openIncidents = Math.floor(numberOption(values.open, "open", 8));
const connectionString = getConnectionString(values.url);
assertDevDatabase(connectionString, values["allow-non-dev"] === true);

async function clearFakeData(db: Database): Promise<void> {
  const fakeIncidentRange = and(
    gte(incidents.id, FAKE_INCIDENT_ID_BASE),
    lt(incidents.id, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT)
  );
  const incidentRange = (column: AnyColumn) =>
    and(gte(column, FAKE_INCIDENT_ID_BASE), lt(column, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT));

  await db.delete(sigaeSnapshots).where(incidentRange(sigaeSnapshots.incidentId));
  await db.delete(incidentChanges).where(incidentRange(incidentChanges.incidentId));
  await db.delete(syncAnomalies).where(incidentRange(syncAnomalies.incidentId));
  await db.delete(incidentSyncState).where(incidentRange(incidentSyncState.incidentId));
  await db.delete(dispatchedVehicles).where(incidentRange(dispatchedVehicles.incidentId));
  await db.delete(dispatchedStations).where(incidentRange(dispatchedStations.incidentId));
  await db.delete(incidents).where(fakeIncidentRange);
}

async function upsertReference(db: Database, reference: ReferenceData): Promise<void> {
  for (const batch of chunk(reference.provinces, 500)) {
    await db
      .insert(provinces)
      .values(batch)
      .onConflictDoUpdate({
        target: provinces.id,
        set: conflictUpdateSetAllColumns(provinces)
      });
  }
  for (const batch of chunk(reference.cantons, 500)) {
    await db
      .insert(cantons)
      .values(batch)
      .onConflictDoUpdate({
        target: cantons.id,
        set: conflictUpdateSetAllColumns(cantons)
      });
  }
  for (const batch of chunk(reference.districts, 500)) {
    await db
      .insert(districts)
      .values(batch)
      .onConflictDoUpdate({
        target: districts.id,
        set: conflictUpdateSetAllColumns(districts)
      });
  }
  for (const batch of chunk(reference.stations, 500)) {
    await db
      .insert(stations)
      .values(batch)
      .onConflictDoUpdate({
        target: stations.id,
        set: conflictUpdateSetAllColumns(stations)
      });
  }
  for (const batch of chunk(reference.vehicles, 500)) {
    await db
      .insert(vehicles)
      .values(batch)
      .onConflictDoUpdate({
        target: vehicles.id,
        set: conflictUpdateSetAllColumns(vehicles)
      });
  }
  for (const batch of chunk(reference.vehicleDisponibility, 500)) {
    await db
      .insert(vehicleDisponibility)
      .values(batch)
      .onConflictDoUpdate({
        target: vehicleDisponibility.id,
        set: conflictUpdateSetAllColumns(vehicleDisponibility)
      });
  }

  const types = [...reference.incidentTypes].sort((left, right) => {
    const depth = left.incidentCode.split(".").length - right.incidentCode.split(".").length;
    return depth !== 0 ? depth : left.id - right.id;
  });
  for (const batch of chunk(types, 500)) {
    await db
      .insert(incidentTypes)
      .values(
        batch.map((row) => ({
          id: row.id,
          incidentCode: row.incidentCode,
          name: row.name,
          parentId: row.parent_id
        }))
      )
      .onConflictDoUpdate({
        target: incidentTypes.id,
        set: conflictUpdateSetAllColumns(incidentTypes)
      });
  }
}

async function seedHistory(
  db: Database,
  reference: ReferenceData,
  seedValue: number,
  dayCount: number
): Promise<{ incidents: number; vehicles: number; stations: number }> {
  const now = new Date();
  const today = startOfCostaRicaDay(now);
  const rng = mulberry32(seedValue);
  let incidentSequence = 0;
  let stationSequence = 0;
  let vehicleSequence = 0;
  let incidentCount = 0;
  let stationCount = 0;
  let vehicleCount = 0;

  for (let offset = dayCount - 1; offset >= 0; offset--) {
    const dayStart = startOfCostaRicaDay(today, -offset);
    if (dayStart > now) continue;

    const dailyCount = dailyIncidentCount(rng, dayStart);
    const incidentRows: (typeof incidents.$inferInsert)[] = [];
    const stationRows: (typeof dispatchedStations.$inferInsert)[] = [];
    const vehicleRows: (typeof dispatchedVehicles.$inferInsert)[] = [];

    for (let index = 0; index < dailyCount; index++) {
      const timestamp = incidentTimestampForDay(rng, dayStart);
      if (timestamp > now) continue;

      let candidateStationSeq = stationSequence;
      let candidateVehicleSeq = vehicleSequence;
      const id = assertWithinFakeRange(
        FAKE_INCIDENT_ID_BASE + incidentSequence,
        FAKE_INCIDENT_ID_BASE,
        "incident"
      );
      const built = buildClosedIncident({
        id,
        consecutive: incidentSequence,
        timestamp,
        reference,
        rng,
        allocateStationId: () =>
          assertWithinFakeRange(
            FAKE_DISPATCHED_STATION_ID_BASE + candidateStationSeq++,
            FAKE_DISPATCHED_STATION_ID_BASE,
            "dispatched station"
          ),
        allocateVehicleId: () =>
          assertWithinFakeRange(
            FAKE_DISPATCHED_VEHICLE_ID_BASE + candidateVehicleSeq++,
            FAKE_DISPATCHED_VEHICLE_ID_BASE,
            "dispatched vehicle"
          )
      });
      if (built.incident.closedAt && built.incident.closedAt > now) continue;

      stationSequence = candidateStationSeq;
      vehicleSequence = candidateVehicleSeq;
      incidentRows.push(built.incident);
      stationRows.push(...built.stations);
      vehicleRows.push(...built.vehicles);
      incidentSequence++;
    }

    if (incidentRows.length === 0) continue;

    await db.transaction(async (tx) => {
      await tx.insert(incidents).values(incidentRows);
      if (stationRows.length > 0) {
        await tx.insert(dispatchedStations).values(stationRows);
      }
      if (vehicleRows.length > 0) {
        await tx.insert(dispatchedVehicles).values(vehicleRows);
      }
    });

    incidentCount += incidentRows.length;
    stationCount += stationRows.length;
    vehicleCount += vehicleRows.length;

    if ((offset + 1) % 30 === 0 || offset === 0) {
      console.info(
        `  seeded ${incidentCount.toLocaleString()} incidents (${dayCount - offset}/${dayCount} days)`
      );
    }
  }

  return { incidents: incidentCount, vehicles: vehicleCount, stations: stationCount };
}

async function seedOpenIncidents(
  db: Database,
  reference: ReferenceData,
  count: number,
  seedValue: number,
  startSequence: number,
  startStationSequence: number,
  startVehicleSequence: number
): Promise<{ incidents: number; stations: number; vehicles: number }> {
  if (count === 0) return { incidents: 0, stations: 0, vehicles: 0 };

  const now = new Date();
  const rng = mulberry32(seedValue + count);
  let incidentSequence = startSequence;
  let stationSequence = startStationSequence;
  let vehicleSequence = startVehicleSequence;
  let created = 0;

  for (let index = 0; index < count; index++) {
    let built: ReturnType<typeof buildOpenIncident> = null;
    let ageMinutes = 10;
    for (let attempt = 0; attempt < 6 && !built; attempt++) {
      const timestamp = new Date(now.getTime() - (ageMinutes + rng() * 10) * 60_000);
      built = buildOpenIncident({
        id: assertWithinFakeRange(
          FAKE_INCIDENT_ID_BASE + incidentSequence,
          FAKE_INCIDENT_ID_BASE,
          "incident"
        ),
        consecutive: incidentSequence,
        timestamp,
        now,
        reference,
        rng,
        allocateStationId: () =>
          assertWithinFakeRange(
            FAKE_DISPATCHED_STATION_ID_BASE + stationSequence++,
            FAKE_DISPATCHED_STATION_ID_BASE,
            "dispatched station"
          ),
        allocateVehicleId: () =>
          assertWithinFakeRange(
            FAKE_DISPATCHED_VEHICLE_ID_BASE + vehicleSequence++,
            FAKE_DISPATCHED_VEHICLE_ID_BASE,
            "dispatched vehicle"
          )
      });
      ageMinutes += 10;
    }
    if (!built) continue;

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

    incidentSequence++;
    created++;
  }

  return {
    incidents: created,
    stations: stationSequence - startStationSequence,
    vehicles: vehicleSequence - startVehicleSequence
  };
}

async function main(): Promise<void> {
  const db = createDatabase(connectionString);
  const lockClient = await db.$client.connect();
  const lock = await lockClient.query<{ locked: boolean }>(
    "select pg_try_advisory_lock($1) as locked",
    [SEED_LOCK_KEY]
  );
  if (!lock.rows[0]?.locked) {
    lockClient.release();
    await db.$client.end();
    throw new Error("Another dev seed is already running against this database.");
  }

  try {
    if (values.reset === true) {
      console.info("Clearing previous fake incidents...");
      await clearFakeData(db);
      console.info("Fake incidents cleared. Nothing else was written.");
      return;
    }

    if (values["skip-migrate"] !== true) {
      console.info("Applying migrations...");
      const result = await migrateDatabase(connectionString);
      console.info(
        result.applied.length > 0
          ? `  applied ${result.applied.length} migration(s)`
          : "  database already up to date"
      );
    }

    const reference = loadReference();
    console.info(
      `Reference data: ${reference.stations.length} stations, ${reference.vehicles.length} vehicles, ${reference.incidentTypes.length} incident types`
    );

    console.info("Clearing previous fake incidents...");
    await clearFakeData(db);

    if (values["skip-reference"] !== true) {
      console.info("Upserting reference data...");
      await upsertReference(db, reference);
    }

    let history = { incidents: 0, vehicles: 0, stations: 0 };
    if (values["skip-history"] !== true && days > 0) {
      console.info(`Generating ${days} days of incident history...`);
      history = await seedHistory(db, reference, seed, days);
    }

    console.info(`Creating ${openIncidents} open incidents...`);
    const open = await seedOpenIncidents(
      db,
      reference,
      openIncidents,
      seed,
      history.incidents,
      history.stations,
      history.vehicles
    );

    const fakeRange = and(
      gte(incidents.id, FAKE_INCIDENT_ID_BASE),
      lt(incidents.id, FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT)
    );
    const [total] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(incidents)
      .where(fakeRange);

    console.info("");
    console.info("Dev data ready.");
    console.info(`  incidents: ${(total?.count ?? 0).toLocaleString()} (${open.incidents} open)`);
    console.info(
      `  dispatched stations: ${(history.stations + open.stations).toLocaleString()}, vehicles: ${(history.vehicles + open.vehicles).toLocaleString()}`
    );
    console.info("  reference data is upserted, never replaced");
  } finally {
    await lockClient.query("select pg_advisory_unlock($1)", [SEED_LOCK_KEY]);
    lockClient.release();
    await db.$client.end();
  }
}

try {
  await main();
} catch (error) {
  console.error("Could not prepare the dev data.", error);
  process.exitCode = 1;
}
