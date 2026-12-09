import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./helpers";

const mocks = vi.hoisted(() => ({
  execute: vi.fn()
}));

vi.mock("@emergenciascr/db/index", () => ({
  db: { execute: mocks.execute },
  sql: vi.fn(() => "select 1")
}));

const { healthRoute } = await import("../src/routes/health");

const app = createTestApp([healthRoute]);

describe("GET /api/health", () => {
  beforeEach(() => {
    mocks.execute.mockReset();
  });

  it("reports a healthy API without caching", async () => {
    mocks.execute.mockResolvedValue([]);

    const response = await app.fetch(new Request("http://localhost/api/health"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ status: "ok" });
  });

  it("reports an unavailable database", async () => {
    mocks.execute.mockRejectedValue(new Error("down"));

    const response = await app.fetch(new Request("http://localhost/api/health"));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ status: "error", message: "Database unavailable" });
  });
});
