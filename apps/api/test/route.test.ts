import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineRoute } from "../src/core/route";
import { createTestApp } from "./helpers";

import type { RequestLogEntry } from "../src/core/log";

const routes = [
  defineRoute({
    method: "GET",
    path: "/api/echo/:id",
    summary: "Echo",
    params: z.object({ id: z.coerce.number().int().positive() }),
    query: z.object({ q: z.string().optional() }),
    responses: { 200: { description: "Echoed values" } },
    handler: (context) => context.json({ id: context.params.id, q: context.query.q ?? null })
  }),
  defineRoute({
    method: "GET",
    path: "/api/search",
    summary: "Search",
    query: z.object({ q: z.string().min(3) }),
    responses: { 200: { description: "Search" } },
    handler: (context) => context.json({ q: context.query.q })
  }),
  defineRoute({
    method: "GET",
    path: "/api/boom",
    summary: "Boom",
    responses: { 200: { description: "Never" } },
    handler: () => {
      throw new Error("kaboom");
    }
  })
];

type ProblemBody = {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  requestId: string;
  errors?: Array<{ field: string; code: string; message: string }>;
};

function expectProblem(body: ProblemBody, status: number, slug: string, instance: string) {
  expect(body).toMatchObject({
    type: `https://emergenciascr.com/problems/${slug}`,
    status,
    instance,
    requestId: expect.any(String)
  });
  expect(body.title.length).toBeGreaterThan(0);
  expect(body.detail.length).toBeGreaterThan(0);
}

describe("defineRoute", () => {
  it("parses and coerces params and query values", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(new Request("http://localhost/api/echo/42?q=hola"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ id: 42, q: "hola" });
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("ratelimit-limit")).toBe("100");
  });

  it("returns a 400 problem for invalid params", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(new Request("http://localhost/api/echo/nope"));
    const body = (await response.json()) as ProblemBody;

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expectProblem(body, 400, "bad-request", "/api/echo/nope");
    expect(body.requestId).toBe(response.headers.get("x-request-id"));
    expect(body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "id",
          code: expect.any(String),
          message: expect.any(String)
        })
      ])
    );
  });

  it("returns a 400 problem for invalid query values", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(new Request("http://localhost/api/search?q=no"));
    const body = (await response.json()) as ProblemBody;

    expect(response.status).toBe(400);
    expect(body.errors?.[0]?.field).toBe("q");
  });

  it("returns a 404 problem for unknown routes", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(new Request("http://localhost/api/missing"));
    const body = (await response.json()) as ProblemBody;

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expectProblem(body, 404, "not-found", "/api/missing");
    expect(body.errors).toBeUndefined();
  });

  it("returns a 405 problem with an Allow header for unsupported methods", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(
      new Request("http://localhost/api/echo/1", { method: "POST" })
    );
    const body = (await response.json()) as ProblemBody;

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toContain("GET");
    expectProblem(body, 405, "method-not-allowed", "/api/echo/1");
  });

  it("returns a 500 problem and logs the error when a handler throws", async () => {
    const entries: RequestLogEntry[] = [];
    const app = createTestApp(routes, { logger: (entry) => entries.push(entry) });
    const response = await app.fetch(new Request("http://localhost/api/boom"));
    const body = (await response.json()) as ProblemBody;

    expect(response.status).toBe(500);
    expectProblem(body, 500, "internal-server-error", "/api/boom");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.status).toBe(500);
    expect(entries[0]?.method).toBe("GET");
    expect(entries[0]?.path).toBe("/api/boom");
    expect(entries[0]?.error?.message).toBe("kaboom");
  });

  it("serves HEAD responses without a body", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(
      new Request("http://localhost/api/echo/7", { method: "HEAD" })
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });
});
