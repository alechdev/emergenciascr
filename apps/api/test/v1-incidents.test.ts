import { beforeEach, describe, expect, it, vi } from "vitest";

import { encodeIncidentCursor, decodeIncidentCursor } from "../src/lib/cursor";
import { createTestApp } from "./helpers";

import type { IncidentV1Detail, IncidentV1ListItem } from "@emergenciascr/db/queries/incidents-v1";

const mocks = vi.hoisted(() => ({
  getIncidentsV1: vi.fn(),
  getIncidentByIdV1: vi.fn()
}));

vi.mock("@emergenciascr/db/queries/incidents-v1", () => ({
  getIncidentsV1: mocks.getIncidentsV1,
  getIncidentByIdV1: mocks.getIncidentByIdV1
}));

const { incidentsRoutes } = await import("../src/routes/v1/incidents");

const app = createTestApp(incidentsRoutes);

function listItem(overrides: Partial<IncidentV1ListItem> = {}): IncidentV1ListItem {
  return {
    id: 42,
    isOpen: true,
    EEConsecutive: "EE-042-2026",
    address: "FRENTE A LA IGLESIA",
    incidentTimestamp: new Date("2026-12-09T10:15:00.000Z"),
    closedAt: null,
    closedAtSource: null,
    modifiedAt: new Date("2026-12-09T10:20:00.000Z"),
    importantDetails: "INCENDIO EN CASA",
    latitude: 9.93,
    longitude: -84.08,
    coordinatesClearedUpstream: false,
    provinceName: "SAN JOSE",
    cantonName: "MONTES DE OCA",
    districtName: "SAN PEDRO",
    responsibleStation: {
      id: 7,
      stationKey: "1-1",
      name: "ESTACION DE BOMBEROS DE SAN PEDRO",
      latitude: 9.932,
      longitude: -84.05
    },
    dispatchType: { code: "1", name: "INCENDIO" },
    specificDispatchType: { code: "1.1", name: "INCENDIO ESTRUCTURAL" },
    actualType: { code: "1", name: "INCENDIO" },
    specificActualType: { code: "1.1", name: "INCENDIO ESTRUCTURAL" },
    stationsCount: 2,
    vehiclesCount: 3,
    ...overrides
  };
}

function detailItem(overrides: Partial<IncidentV1Detail> = {}): IncidentV1Detail {
  return {
    ...listItem(),
    controlledAt: new Date("2026-12-09T10:30:00.000Z"),
    fireUnderControlAt: new Date("2026-12-09T10:40:00.000Z"),
    lossesStoppedAt: new Date("2026-12-09T10:50:00.000Z"),
    allClearAt: null,
    dispatchedStations: [
      {
        station: { id: 7, stationKey: "1-1", name: "ESTACION DE BOMBEROS DE SAN PEDRO" },
        serviceTypeId: 1,
        attentionOnFoot: false
      },
      {
        station: { id: 8, stationKey: "1-2", name: "ESTACION DE BOMBEROS DE CURRI" },
        serviceTypeId: 0,
        attentionOnFoot: true
      }
    ],
    dispatchedVehicles: [
      {
        id: 100,
        vehicleId: 55,
        stationId: 7,
        vehicleInternalNumber: null,
        attentionOnFoot: false,
        dispatchedTime: new Date("2026-12-09T10:16:00.000Z"),
        arrivalTime: new Date("2026-12-09T10:25:00.000Z"),
        departureTime: null,
        baseReturnTime: null,
        vehicle: { plate: "ABC123", descriptionType: "BOMBERO", internalNumber: "M-55" },
        station: { id: 7, stationKey: "1-1", name: "ESTACION DE BOMBEROS DE SAN PEDRO" }
      },
      {
        id: 101,
        vehicleId: null,
        stationId: 8,
        vehicleInternalNumber: null,
        attentionOnFoot: true,
        dispatchedTime: null,
        arrivalTime: null,
        departureTime: null,
        baseReturnTime: null,
        vehicle: null,
        station: { id: 8, stationKey: "1-2", name: "ESTACION DE BOMBEROS DE CURRI" }
      }
    ],
    ...overrides
  };
}

describe("GET /api/v1/incidents", () => {
  beforeEach(() => {
    mocks.getIncidentsV1.mockReset();
    mocks.getIncidentByIdV1.mockReset();
  });

  it("returns the public incident summary shape", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [listItem()],
      meta: { hasMore: false, nextCursor: null }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=30, s-maxage=60, stale-while-revalidate=60"
    );
    expect(body.meta).toEqual({ limit: 25, nextCursor: null, hasMore: false });
    expect(body.data).toHaveLength(1);

    const incident = body.data[0];
    expect(incident).toMatchObject({
      id: 42,
      consecutive: "EE-042-2026",
      details: "Incendio en casa",
      address: "Frente a la Iglesia",
      isOpen: true,
      reportedAt: "2026-12-09T10:15:00.000Z",
      updatedAt: "2026-12-09T10:20:00.000Z",
      closedAt: null,
      closedAtSource: null,
      coordinates: { latitude: 9.93, longitude: -84.08, isApproximate: false },
      location: { province: "San José", canton: "Montes de Oca", district: "San Pedro" },
      classification: {
        reported: {
          category: { code: "1", name: "Incendio" },
          specific: { code: "1.1", name: "Incendio estructural" }
        },
        dispatched: {
          category: { code: "1", name: "Incendio" },
          specific: { code: "1.1", name: "Incendio estructural" }
        }
      },
      responsibleStation: {
        id: 7,
        key: "1-1",
        name: expect.stringContaining("Bomberos")
      },
      dispatchSummary: { stationsCount: 2, vehiclesCount: 3 }
    });
    expect(incident.title).toContain("Incendio en casa");
    expect(incident.slug).toBeUndefined();
    expect(incident.statistics).toBeUndefined();
    expect(incident.imageUrl).toBeUndefined();
    expect(incident.mapImageUrl).toBeUndefined();
    expect(incident.totalDispatched).toBeUndefined();
  });

  it("falls back to the responsible station coordinates and marks them approximate", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [listItem({ latitude: 0, longitude: 0 })],
      meta: { hasMore: false, nextCursor: null }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents"));
    const body = await response.json();

    expect(body.data[0].coordinates).toMatchObject({ isApproximate: true });
    expect(body.data[0].coordinates.latitude).not.toBe(0);
  });

  it("returns null coordinates when neither the incident nor the station has valid ones", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [
        listItem({
          latitude: 0,
          longitude: 0,
          responsibleStation: {
            id: 7,
            stationKey: "1-1",
            name: "ESTACION",
            latitude: 0,
            longitude: 0
          }
        })
      ],
      meta: { hasMore: false, nextCursor: null }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents"));
    const body = await response.json();

    expect(body.data[0].coordinates).toBeNull();
  });

  it("encodes and decodes the opaque cursor", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [listItem()],
      meta: {
        hasMore: true,
        nextCursor: { sortValue: "2026-12-09T10:15:00.000Z", id: 42 }
      }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents"));
    const body = await response.json();

    expect(body.meta.hasMore).toBe(true);
    expect(decodeIncidentCursor(body.meta.nextCursor)).toEqual({
      v: "2026-12-09T10:15:00.000Z",
      id: 42
    });
  });

  it("passes a decoded cursor and the sort options to the query", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [],
      meta: { hasMore: false, nextCursor: null }
    });
    const cursor = encodeIncidentCursor({
      sortValue: "2026-12-09T10:15:00.000Z",
      id: 42
    });

    const response = await app.fetch(
      new Request(`http://localhost/api/v1/incidents?cursor=${cursor}&sort=-updatedAt&limit=10`)
    );

    expect(response.status).toBe(200);
    expect(mocks.getIncidentsV1).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 10,
        sortField: "updatedAt",
        sortDirection: "desc",
        cursor: { sortValue: "2026-12-09T10:15:00.000Z", id: 42 }
      })
    );
  });

  it("rejects a malformed cursor with a problem response", async () => {
    const response = await app.fetch(
      new Request("http://localhost/api/v1/incidents?cursor=not-a-cursor")
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(body).toMatchObject({
      type: "https://emergenciascr.com/problems/bad-request",
      title: "Bad Request",
      status: 400,
      instance: "/api/v1/incidents",
      requestId: expect.any(String)
    });
    expect(body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "cursor" })])
    );
    expect(mocks.getIncidentsV1).not.toHaveBeenCalled();
  });

  it("rejects a cursor that does not match the sort field", async () => {
    const cursor = encodeIncidentCursor({ sortValue: 42, id: 42 });

    const response = await app.fetch(
      new Request(`http://localhost/api/v1/incidents?cursor=${cursor}&sort=-reportedAt`)
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.errors).toEqual([
      expect.objectContaining({ field: "cursor", code: "invalid_cursor" })
    ]);
  });

  it("parses comma-separated and repeated filters", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [],
      meta: { hasMore: false, nextCursor: null }
    });

    const response = await app.fetch(
      new Request(
        "http://localhost/api/v1/incidents?stations=1,2&ids=3&ids=4&types=1.1,1.2&status=open"
      )
    );

    expect(response.status).toBe(200);
    expect(mocks.getIncidentsV1).toHaveBeenCalledWith(
      expect.objectContaining({
        stations: [1, 2],
        ids: [3, 4],
        types: ["1.1", "1.2"],
        status: "open"
      })
    );
  });

  it("parses a valid bounding box", async () => {
    mocks.getIncidentsV1.mockResolvedValue({
      data: [],
      meta: { hasMore: false, nextCursor: null }
    });

    const response = await app.fetch(
      new Request("http://localhost/api/v1/incidents?bbox=-85,8,-83,11")
    );

    expect(response.status).toBe(200);
    expect(mocks.getIncidentsV1).toHaveBeenCalledWith(
      expect.objectContaining({ bbox: { west: -85, south: 8, east: -83, north: 11 } })
    );
  });

  it.each([
    ["three values", "bbox=1,2,3"],
    ["non-numeric values", "bbox=a,b,c,d"],
    ["west greater than east", "bbox=20,1,10,50"],
    ["south greater than north", "bbox=1,50,20,10"],
    ["longitude out of range", "bbox=-181,1,20,50"],
    ["latitude out of range", "bbox=1,-91,20,50"]
  ])("rejects an invalid bbox (%s)", async (_label, search) => {
    const response = await app.fetch(new Request(`http://localhost/api/v1/incidents?${search}`));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "bbox" })])
    );
    expect(mocks.getIncidentsV1).not.toHaveBeenCalled();
  });

  it.each(["sort=popular", "status=unknown", "limit=101", "limit=0", "from=2026-12-09T10:00:00"])(
    "rejects invalid query %s",
    async (search) => {
      const response = await app.fetch(new Request(`http://localhost/api/v1/incidents?${search}`));

      expect(response.status).toBe(400);
      expect(mocks.getIncidentsV1).not.toHaveBeenCalled();
    }
  );

  it("rejects more than 100 incident ids", async () => {
    const ids = Array.from({ length: 101 }, (_, index) => index + 1).join(",");
    const response = await app.fetch(new Request(`http://localhost/api/v1/incidents?ids=${ids}`));

    expect(response.status).toBe(400);
  });
});

describe("GET /api/v1/incidents/:id", () => {
  beforeEach(() => {
    mocks.getIncidentsV1.mockReset();
    mocks.getIncidentByIdV1.mockReset();
  });

  it("returns the incident detail with milestones and dispatched stations", async () => {
    mocks.getIncidentByIdV1.mockResolvedValue(detailItem());

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents/42"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=30, s-maxage=60, stale-while-revalidate=60"
    );
    expect(body).toMatchObject({
      id: 42,
      consecutive: "EE-042-2026",
      milestones: {
        controlledAt: "2026-12-09T10:30:00.000Z",
        fireUnderControlAt: "2026-12-09T10:40:00.000Z",
        lossesStoppedAt: "2026-12-09T10:50:00.000Z",
        allClearAt: null
      }
    });
    expect(body.slug).toBeUndefined();
    expect(body.statistics).toBeUndefined();
    expect(body.imageUrl).toBeUndefined();
    expect(body.mapImageUrl).toBeUndefined();

    expect(body.dispatchedStations).toHaveLength(2);
    expect(body.dispatchedStations[0]).toMatchObject({
      id: 7,
      key: "1-1",
      name: expect.stringContaining("Bomberos"),
      isResponsible: true,
      isOnFoot: false,
      vehicles: [
        {
          dispatchId: 100,
          vehicleId: 55,
          unitNumber: "M-55",
          plate: "ABC123",
          type: "BOMBERO",
          isOnFoot: false,
          dispatchedAt: "2026-12-09T10:16:00.000Z",
          arrivedAt: "2026-12-09T10:25:00.000Z",
          departedAt: null,
          returnedToBaseAt: null
        }
      ]
    });
    expect(body.dispatchedStations[1]).toMatchObject({
      id: 8,
      isResponsible: false,
      isOnFoot: true,
      vehicles: [
        {
          dispatchId: 101,
          vehicleId: null,
          unitNumber: null,
          plate: null,
          type: null,
          isOnFoot: true
        }
      ]
    });
  });

  it("caches closed incidents for three hours", async () => {
    mocks.getIncidentByIdV1.mockResolvedValue(
      detailItem({ isOpen: false, closedAt: new Date("2026-12-09T12:00:00.000Z") })
    );

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents/42"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=10800, stale-while-revalidate=10800"
    );
  });

  it("returns a 404 problem when the incident does not exist", async () => {
    mocks.getIncidentByIdV1.mockResolvedValue(null);

    const response = await app.fetch(new Request("http://localhost/api/v1/incidents/999"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(body).toMatchObject({
      type: "https://emergenciascr.com/problems/not-found",
      title: "Not Found",
      status: 404,
      detail: "Incident 999 was not found.",
      instance: "/api/v1/incidents/999"
    });
  });

  it("rejects a non-positive identifier", async () => {
    const response = await app.fetch(new Request("http://localhost/api/v1/incidents/0"));

    expect(response.status).toBe(400);
    expect(mocks.getIncidentByIdV1).not.toHaveBeenCalled();
  });
});
