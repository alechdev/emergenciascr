import { describe, expect, it } from "vitest";

import { defineRoute } from "../src/core/route";
import { createTestApp } from "./helpers";

const routes = [
  defineRoute({
    method: "GET",
    path: "/api/ping",
    summary: "Ping",
    responses: { 200: { description: "Pong" } },
    handler: (context) => context.json({ ok: true })
  })
];

describe("CORS middleware", () => {
  it("allows any origin by default", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(
      new Request("http://localhost/api/ping", {
        headers: { Origin: "https://example.com" }
      })
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-expose-headers")).toContain("RateLimit-Limit");
  });

  it("answers preflight requests with 204 and the allow headers", async () => {
    const app = createTestApp(routes);
    const response = await app.fetch(
      new Request("http://localhost/api/ping", {
        method: "OPTIONS",
        headers: {
          Origin: "https://example.com",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "X-Custom"
        }
      })
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-methods")).toContain("GET");
    expect(response.headers.get("access-control-allow-headers")).toBe("X-Custom");
    expect(response.headers.get("access-control-max-age")).toBe("86400");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("echoes an allowed origin from a configured list", async () => {
    const app = createTestApp(routes, {
      corsOrigin: "https://a.example, https://b.example"
    });
    const response = await app.fetch(
      new Request("http://localhost/api/ping", {
        headers: { Origin: "https://b.example" }
      })
    );

    expect(response.headers.get("access-control-allow-origin")).toBe("https://b.example");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("omits the allow origin for an unlisted origin", async () => {
    const app = createTestApp(routes, {
      corsOrigin: "https://a.example"
    });
    const response = await app.fetch(
      new Request("http://localhost/api/ping", {
        headers: { Origin: "https://c.example" }
      })
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });
});
