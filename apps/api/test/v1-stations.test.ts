import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./helpers";

const mocks = vi.hoisted(() => ({
  getStationsList: vi.fn(),
  getStationById: vi.fn()
}));

vi.mock("@emergenciascr/db/queries/stations", () => ({
  getStationsList: mocks.getStationsList,
  getStationById: mocks.getStationById
}));

const { stationsRoutes } = await import("../src/routes/v1/stations");

const app = createTestApp(stationsRoutes);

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

describe("GET /api/v1/stations", () => {
  beforeEach(() => {
    mocks.getStationsList.mockReset();
    mocks.getStationById.mockReset();
  });

  it("returns the public station shape", async () => {
    mocks.getStationsList.mockResolvedValue({
      data: [stationRow],
      meta: {
        page: 1,
        limit: 50,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/stations"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=300, stale-while-revalidate=300"
    );
    expect(body.meta).toEqual({
      page: 1,
      limit: 50,
      total: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false
    });
    expect(body.data).toEqual([
      {
        id: 1,
        key: "1-1",
        name: expect.stringContaining("Acosta"),
        isOperative: true,
        coordinates: { latitude: 9.93, longitude: -84.08 },
        address: "Costado Norte del Parque",
        radioChannel: "Canal 1",
        contact: {
          phone: "2222-2222",
          fax: null,
          email: "acosta@bomberos.go.cr"
        }
      }
    ]);
    expect(body.data[0].sigaeName).toBeUndefined();
    expect(body.data[0].stationKey).toBeUndefined();
  });

  it("returns null coordinates for invalid or zeroed coordinates", async () => {
    mocks.getStationsList.mockResolvedValue({
      data: [{ ...stationRow, latitude: "0", longitude: "0" }],
      meta: {
        page: 1,
        limit: 50,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/stations"));
    const body = await response.json();

    expect(body.data[0].coordinates).toBeNull();
  });

  it("passes filters, sorting and pagination to the query", async () => {
    mocks.getStationsList.mockResolvedValue({
      data: [],
      meta: {
        page: 2,
        limit: 100,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: true
      }
    });

    const response = await app.fetch(
      new Request(
        "http://localhost/api/v1/stations?limit=100&page=2&sort=-name&q=acosta&key=1-1&isOperative=true&bbox=-85,8,-83,11"
      )
    );

    expect(response.status).toBe(200);
    expect(mocks.getStationsList).toHaveBeenCalledWith({
      limit: 100,
      page: 2,
      sort: ["name", "desc"],
      q: "acosta",
      key: "1-1",
      operative: true,
      bbox: { west: -85, south: 8, east: -83, north: 11 }
    });
  });

  it("uses the documented defaults", async () => {
    mocks.getStationsList.mockResolvedValue({
      data: [],
      meta: {
        page: 1,
        limit: 50,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false
      }
    });

    await app.fetch(new Request("http://localhost/api/v1/stations"));

    expect(mocks.getStationsList).toHaveBeenCalledWith({
      limit: 50,
      page: 1,
      sort: ["stationKey", "asc"],
      q: null,
      key: null,
      operative: null,
      bbox: null
    });
  });

  it.each(["isOperative=yes", "limit=201", "limit=0", "page=0", "sort=province", "bbox=1,2,3"])(
    "rejects invalid query %s",
    async (search) => {
      const response = await app.fetch(new Request(`http://localhost/api/v1/stations?${search}`));
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.type).toBe("https://emergenciascr.com/problems/bad-request");
      expect(mocks.getStationsList).not.toHaveBeenCalled();
    }
  );
});

describe("GET /api/v1/stations/:id", () => {
  beforeEach(() => {
    mocks.getStationsList.mockReset();
    mocks.getStationById.mockReset();
  });

  it("returns the station directly at the top level", async () => {
    mocks.getStationById.mockResolvedValue(stationRow);

    const response = await app.fetch(new Request("http://localhost/api/v1/stations/1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=300, stale-while-revalidate=300"
    );
    expect(body).toMatchObject({
      id: 1,
      key: "1-1",
      name: expect.stringContaining("Acosta"),
      isOperative: true,
      coordinates: { latitude: 9.93, longitude: -84.08 }
    });
    expect(body.station).toBeUndefined();
    expect(mocks.getStationById).toHaveBeenCalledWith({ id: 1 });
  });

  it("returns a 404 problem when the station does not exist", async () => {
    mocks.getStationById.mockResolvedValue(null);

    const response = await app.fetch(new Request("http://localhost/api/v1/stations/999"));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      type: "https://emergenciascr.com/problems/not-found",
      title: "Not Found",
      status: 404,
      detail: "Station 999 was not found.",
      instance: "/api/v1/stations/999"
    });
  });

  it("rejects a non-positive identifier", async () => {
    const response = await app.fetch(new Request("http://localhost/api/v1/stations/-1"));

    expect(response.status).toBe(400);
    expect(mocks.getStationById).not.toHaveBeenCalled();
  });
});
