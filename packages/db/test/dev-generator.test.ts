import { describe, expect, it } from "vitest";

import { assertDevDatabase, getConnectionString } from "../scripts/dev/connection";
import {
  assertWithinFakeRange,
  buildClosedIncident,
  buildLiveIncident,
  buildOpenIncident,
  chooseDispatchPlan,
  dailyIncidentCount,
  FAKE_DISPATCHED_STATION_ID_BASE,
  FAKE_DISPATCHED_VEHICLE_ID_BASE,
  FAKE_ID_LIMIT,
  FAKE_INCIDENT_ID_BASE
} from "../scripts/dev/generator";
import { mulberry32 } from "../scripts/dev/random";
import { loadReference } from "../scripts/dev/reference";

const reference = loadReference();

describe("dev reference data", () => {
  it("loads the committed public reference tables", () => {
    expect(reference.provinces).toHaveLength(7);
    expect(reference.cantons).toHaveLength(84);
    expect(reference.districts).toHaveLength(500);
    expect(reference.stations).toHaveLength(155);
    expect(reference.vehicles).toHaveLength(427);
    expect(reference.incidentTypes).toHaveLength(605);
    expect(reference.templates.length).toBeGreaterThan(500);
  });

  it("only uses incident type codes that exist", () => {
    const codes = new Set(reference.incidentTypes.map((type) => type.incidentCode));
    for (const template of reference.templates) {
      for (const code of [
        template.incident_code,
        template.specific_code,
        template.dispatch_code,
        template.specific_dispatch_code
      ]) {
        if (code) expect(codes.has(code)).toBe(true);
      }
    }
  });
});

describe("dev incident generator", () => {
  it("builds a closed incident with ordered dispatch times", () => {
    const built = buildClosedIncident({
      id: FAKE_INCIDENT_ID_BASE,
      consecutive: 0,
      timestamp: new Date("2026-10-10T20:25:19.000Z"),
      reference,
      rng: mulberry32(1),
      allocateStationId: (() => {
        let id = FAKE_DISPATCHED_STATION_ID_BASE;
        return () => id++;
      })(),
      allocateVehicleId: (() => {
        let id = FAKE_DISPATCHED_VEHICLE_ID_BASE;
        return () => id++;
      })()
    });

    expect(built.incident.isOpen).toBe(false);
    expect(built.incident.closedAt).toBeInstanceOf(Date);
    expect(built.incident.closedAt?.getTime()).toBeGreaterThan(
      built.incident.incidentTimestamp.getTime()
    );
    expect(built.stations.length).toBeGreaterThan(0);
    expect(built.vehicles.length).toBeGreaterThan(0);

    for (const vehicle of built.vehicles) {
      expect(vehicle.dispatchedTime).toBeInstanceOf(Date);
      expect(vehicle.arrivalTime?.getTime()).toBeGreaterThanOrEqual(
        vehicle.dispatchedTime?.getTime() ?? 0
      );
      expect(vehicle.departureTime?.getTime()).toBeGreaterThanOrEqual(
        vehicle.arrivalTime?.getTime() ?? 0
      );
      expect(vehicle.baseReturnTime?.getTime()).toBeGreaterThanOrEqual(
        vehicle.departureTime?.getTime() ?? 0
      );
    }
  });

  it("keeps dispatch plans consistent with the reference stations", () => {
    const station = reference.stations.find((row) => row.id === 43);
    expect(station).toBeDefined();
    const plan = chooseDispatchPlan(FAKE_INCIDENT_ID_BASE + 1, 43, reference);

    expect(plan.stations[0]).toEqual({ stationId: 43, serviceTypeId: 1 });
    for (const vehicle of plan.vehicles) {
      expect(plan.stations.some((row) => row.stationId === vehicle.stationId)).toBe(true);
      if (vehicle.vehicleId !== null) {
        expect(reference.stationsById.has(vehicle.stationId)).toBe(true);
      }
    }
  });

  it("generates a deterministic daily count", () => {
    const day = new Date("2026-03-15T06:00:00.000Z");
    const first = dailyIncidentCount(mulberry32(7), day);
    const second = dailyIncidentCount(mulberry32(7), day);
    expect(first).toBe(second);
    expect(first).toBeGreaterThan(0);
  });

  it("never places open incident timestamps in the future", () => {
    const now = new Date("2026-10-10T20:45:00.000Z");
    const rng = mulberry32(99);
    let stationId = FAKE_DISPATCHED_STATION_ID_BASE;
    let vehicleId = FAKE_DISPATCHED_VEHICLE_ID_BASE;
    let builtCount = 0;

    for (let index = 0; index < 100; index++) {
      const timestamp = new Date(now.getTime() - (5 + (index % 40)) * 60_000);
      const built = buildOpenIncident({
        id: FAKE_INCIDENT_ID_BASE + index,
        consecutive: index,
        timestamp,
        now,
        reference,
        rng,
        allocateStationId: () => stationId++,
        allocateVehicleId: () => vehicleId++
      });
      if (!built) continue;
      builtCount++;

      expect(built.incident.isOpen).toBe(true);
      if (built.incident.controlledAt) {
        expect(built.incident.controlledAt.getTime()).toBeLessThanOrEqual(now.getTime());
      }
      if (built.incident.fireUnderControlAt) {
        expect(built.incident.fireUnderControlAt.getTime()).toBeLessThanOrEqual(now.getTime());
      }
      for (const vehicle of built.vehicles) {
        for (const time of [
          vehicle.dispatchedTime,
          vehicle.arrivalTime,
          vehicle.departureTime,
          vehicle.baseReturnTime
        ]) {
          if (time) expect(time.getTime()).toBeLessThanOrEqual(now.getTime());
        }
      }
    }

    expect(builtCount).toBeGreaterThan(0);
  });

  it("builds a live incident with active sync state and dispatched units", () => {
    const now = new Date("2026-10-10T20:45:00.000Z");
    let stationId = FAKE_DISPATCHED_STATION_ID_BASE;
    let vehicleId = FAKE_DISPATCHED_VEHICLE_ID_BASE;
    const built = buildLiveIncident({
      id: FAKE_INCIDENT_ID_BASE + 500,
      consecutive: 500,
      now,
      reference,
      rng: mulberry32(12),
      allocateStationId: () => stationId++,
      allocateVehicleId: () => vehicleId++
    });

    expect(built.incident.isOpen).toBe(true);
    expect(built.syncState.phase).toBe("active");
    expect(built.stations.length).toBeGreaterThan(0);
    expect(built.vehicles.length).toBeGreaterThan(0);
    for (const vehicle of built.vehicles) {
      expect(vehicle.dispatchedTime).toEqual(now);
      expect(vehicle.arrivalTime).toBeNull();
    }
  });

  it("rejects fake ids outside their reserved range", () => {
    expect(assertWithinFakeRange(FAKE_INCIDENT_ID_BASE, FAKE_INCIDENT_ID_BASE, "incident")).toBe(
      FAKE_INCIDENT_ID_BASE
    );
    expect(() =>
      assertWithinFakeRange(
        FAKE_INCIDENT_ID_BASE + FAKE_ID_LIMIT,
        FAKE_INCIDENT_ID_BASE,
        "incident"
      )
    ).toThrow(/exceeded reserved range/);
  });

  it("normalizes station coordinates to strings", () => {
    for (const station of reference.stations) {
      expect(typeof station.latitude).toBe("string");
      expect(typeof station.longitude).toBe("string");
    }
  });
});

describe("dev database guard", () => {
  it("accepts a loopback dev database", () => {
    expect(() =>
      assertDevDatabase("postgres://user:pass@127.0.0.1:25434/emergenciascr_dev", false)
    ).not.toThrow();
  });

  it("refuses a real database", () => {
    expect(() =>
      assertDevDatabase("postgres://user:pass@127.0.0.1:5432/bomberoscr", false)
    ).toThrow(/Refusing to seed/);
  });

  it("falls back to DRIZZLE_POSTGRES_URL when DEV_DATABASE_URL is empty", () => {
    const prevDev = process.env.DEV_DATABASE_URL;
    const prevDrizzle = process.env.DRIZZLE_POSTGRES_URL;
    try {
      process.env.DEV_DATABASE_URL = "";
      process.env.DRIZZLE_POSTGRES_URL = "postgres://user:pass@127.0.0.1:25434/emergenciascr_dev";
      expect(getConnectionString()).toBe("postgres://user:pass@127.0.0.1:25434/emergenciascr_dev");
    } finally {
      if (prevDev === undefined) delete process.env.DEV_DATABASE_URL;
      else process.env.DEV_DATABASE_URL = prevDev;
      if (prevDrizzle === undefined) delete process.env.DRIZZLE_POSTGRES_URL;
      else process.env.DRIZZLE_POSTGRES_URL = prevDrizzle;
    }
  });
});
