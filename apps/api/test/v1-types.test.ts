import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./helpers";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn()
}));

vi.mock("@emergenciascr/db/index", () => ({
  db: {
    query: {
      incidentTypes: {
        findMany: mocks.findMany
      }
    }
  }
}));

const { typesRoutes } = await import("../src/routes/v1/types");

const app = createTestApp(typesRoutes);

describe("GET /api/v1/types", () => {
  beforeEach(() => {
    mocks.findMany.mockReset();
  });

  it("returns formatted incident types with a total", async () => {
    mocks.findMany.mockResolvedValue([
      { id: 1, incidentCode: "1", name: "INCENDIO", parentId: null },
      { id: 2, incidentCode: "1.1", name: "INCENDIO ESTRUCTURAL", parentId: 1 }
    ]);

    const response = await app.fetch(new Request("http://localhost/api/v1/types"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=3600, stale-while-revalidate=3600"
    );
    expect(body).toEqual({
      data: [
        { code: "1", name: "Incendio", parentCode: null, level: 1 },
        { code: "1.1", name: "Incendio estructural", parentCode: "1", level: 2 }
      ],
      meta: { total: 2 }
    });
  });
});
