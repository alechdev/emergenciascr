import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./helpers";

const mocks = vi.hoisted(() => ({
  getIncidents: vi.fn(),
  getIncidentById: vi.fn(),
  getStationsList: vi.fn(),
  getStationByName: vi.fn(),
  findManyIncidentTypes: vi.fn()
}));

vi.mock("@emergenciascr/db/queries/incidents", () => ({
  getIncidents: mocks.getIncidents,
  getIncidentById: mocks.getIncidentById
}));

vi.mock("@emergenciascr/db/queries/stations", () => ({
  getStationsList: mocks.getStationsList,
  getStationByName: mocks.getStationByName
}));

vi.mock("@emergenciascr/db/index", () => ({
  db: {
    query: {
      incidentTypes: {
        findMany: mocks.findManyIncidentTypes
      }
    }
  }
}));

const { legacyRoutes } = await import("../src/routes/legacy");

const app = createTestApp(legacyRoutes);

const incidentRow = {
  id: 42,
  isOpen: true,
  EEConsecutive: "EE-042-2026",
  address: "FRENTE A LA IGLESIA",
  incidentTimestamp: new Date("2026-12-09T10:15:00.000Z"),
  closedAt: null,
  closedAtSource: null,
  modifiedAt: new Date("2026-12-09T10:20:00.000Z"),
  importantDetails: "INCENDIO EN CASA",
  latitude: "9.93",
  longitude: "-84.08",
  responsibleStation: "ESTACION DE BOMBEROS DE SAN PEDRO",
  responsibleStationLatitude: "9.932",
  responsibleStationLongitude: "-84.05",
  dispatchIncidentType: "INCENDIO",
  dispatchIncidentCode: "1",
  specificDispatchIncidentType: "INCENDIO ESTRUCTURAL",
  specificDispatchIncidentCode: "1.1",
  incidentType: "INCENDIO",
  incidentTypeCode: "1",
  specificIncidentType: "INCENDIO ESTRUCTURAL",
  specificIncidentTypeCode: "1.1",
  districtName: "SAN PEDRO",
  cantonName: "MONTES DE OCA",
  provinceName: "SAN JOSE",
  dispatchedVehiclesCount: 3,
  dispatchedStationsCount: 2,
  totalDispatched: 5
};

const stationRow = {
  id: 1,
  name: "ESTACION DE BOMBEROS DE ACOSTA",
  stationKey: "1-1",
  radioChannel: "Canal 1",
  latitude: "9.93",
  longitude: "-84.08",
  address: "COSTADO NORTE DEL PARQUE",
  phoneNumber: "2222-2222",
  fax: null,
  email: "acosta@bomberos.go.cr",
  isOperative: true
};

function expectDeprecationHeaders(response: Response, successor: string) {
  expect(response.headers.get("deprecation")).toBe("true");
  expect(response.headers.get("link")).toBe(`<${successor}>; rel="successor-version"`);
}

describe("legacy unversioned routes", () => {
  beforeEach(() => {
    mocks.getIncidents.mockReset();
    mocks.getIncidentById.mockReset();
    mocks.getStationsList.mockReset();
    mocks.getStationByName.mockReset();
    mocks.findManyIncidentTypes.mockReset();
  });

  it("keeps the legacy incidents list shape with deprecation headers", async () => {
    mocks.getIncidents.mockResolvedValue({
      meta: { cursor: null, hasPreviousPage: false, hasNextPage: false },
      data: [incidentRow]
    });

    const response = await app.fetch(new Request("http://localhost/api/incidents"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expectDeprecationHeaders(response, "/api/v1/incidents");
    expect(body.meta).toEqual({ cursor: null, hasPreviousPage: false, hasNextPage: false });
    expect(body.data[0]).toMatchObject({
      id: 42,
      EEConsecutive: "EE-042-2026",
      slug: expect.any(String),
      title: expect.any(String),
      dispatchType: { code: "1", name: "Incendio" },
      specificDispatchType: { code: "1.1", name: "Incendio estructural" },
      actualType: { code: "1", name: "Incendio" },
      specificActualType: { code: "1.1", name: "Incendio estructural" },
      responsibleStationName: expect.stringContaining("Bomberos"),
      districtName: "San Pedro",
      dispatchedStationsCount: 2,
      dispatchedVehiclesCount: 3,
      totalDispatched: 5
    });
    expect(body.data[0].consecutive).toBeUndefined();
  });

  it("keeps the legacy stations list shape with deprecation headers", async () => {
    mocks.getStationsList.mockResolvedValue({
      data: [stationRow],
      meta: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });

    const response = await app.fetch(new Request("http://localhost/api/stations"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expectDeprecationHeaders(response, "/api/v1/stations");
    expect(body.data[0]).toMatchObject({
      id: 1,
      stationKey: "1-1",
      name: "ESTACION DE BOMBEROS DE ACOSTA",
      displayName: expect.stringContaining("Acosta"),
      latitude: "9.93",
      longitude: "-84.08"
    });
    expect(body.data[0].key).toBeUndefined();
  });

  it("keeps the legacy station-by-name shape with deprecation headers", async () => {
    mocks.getStationByName.mockResolvedValue(stationRow);

    const response = await app.fetch(
      new Request("http://localhost/api/stations/ESTACION%20DE%20BOMBEROS%20DE%20ACOSTA")
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expectDeprecationHeaders(response, "/api/v1/stations");
    expect(body.station).toMatchObject({
      id: 1,
      displayName: expect.stringContaining("Acosta")
    });
    expect(mocks.getStationByName).toHaveBeenCalledWith({
      name: "ESTACION DE BOMBEROS DE ACOSTA"
    });
  });

  it("keeps the legacy types shape with deprecation headers", async () => {
    mocks.findManyIncidentTypes.mockResolvedValue([
      { id: 1, incidentCode: "1", name: "INCENDIO", parentId: null },
      { id: 2, incidentCode: "1.1", name: "INCENDIO ESTRUCTURAL", parentId: 1 }
    ]);

    const response = await app.fetch(new Request("http://localhost/api/types"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expectDeprecationHeaders(response, "/api/v1/types");
    expect(body.items).toEqual([
      { code: "1", name: "INCENDIO", parentCode: null, level: 1 },
      { code: "1.1", name: "INCENDIO ESTRUCTURAL", parentCode: "1", level: 2 }
    ]);
  });

  it("adds deprecation headers to legacy validation errors", async () => {
    const response = await app.fetch(new Request("http://localhost/api/incidents?pageSize=0"));
    const body = await response.json();

    expect(response.status).toBe(400);
    expectDeprecationHeaders(response, "/api/v1/incidents");
    expect(body.type).toBe("https://emergenciascr.com/problems/bad-request");
    expect(mocks.getIncidents).not.toHaveBeenCalled();
  });

  it("adds deprecation headers to method-not-allowed responses", async () => {
    const response = await app.fetch(
      new Request("http://localhost/api/incidents", { method: "POST" })
    );
    const body = await response.json();

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toContain("GET");
    expectDeprecationHeaders(response, "/api/v1/incidents");
    expect(body.type).toBe("https://emergenciascr.com/problems/method-not-allowed");
  });

  it("returns a problem with deprecation headers when a legacy incident is missing", async () => {
    mocks.getIncidentById.mockResolvedValue(null);

    const response = await app.fetch(new Request("http://localhost/api/incidents/999"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expectDeprecationHeaders(response, "/api/v1/incidents");
    expect(body).toMatchObject({
      type: "https://emergenciascr.com/problems/not-found",
      status: 404,
      detail: "Incident 999 was not found."
    });
  });
});
