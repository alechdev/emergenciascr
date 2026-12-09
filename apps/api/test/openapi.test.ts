import { describe, expect, it } from "vitest";

import { routes } from "../src/routes";
import { createTestApp } from "./helpers";

const EXPECTED_PATHS = [
  "/api/v1/incidents",
  "/api/v1/incidents/{id}",
  "/api/v1/stations",
  "/api/v1/stations/{id}",
  "/api/v1/types",
  "/api/health"
];

const LEGACY_PATHS = ["/api/incidents", "/api/incidents/{id}", "/api/stations", "/api/types"];

describe("OpenAPI document", () => {
  const app = createTestApp(routes);

  it("builds an OpenAPI 3.1 document with every official route", () => {
    const document = app.getOpenApiDocument();

    expect(document.openapi).toBe("3.1.0");
    expect(document.info.title).toBe("API test");
    expect(Object.keys(document.paths).sort()).toEqual([...EXPECTED_PATHS].sort());
    expect(document.tags?.map((tag) => tag.name)).toEqual([
      "Incidents",
      "Stations",
      "Types",
      "Health"
    ]);

    for (const path of LEGACY_PATHS) {
      expect(document.paths[path]).toBeUndefined();
    }
  });

  it("extracts query and path parameters from Zod schemas", () => {
    const document = app.getOpenApiDocument();
    const list = document.paths["/api/v1/incidents"]?.get as {
      parameters: Array<{ name: string; in: string; required: boolean }>;
      responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
    };
    const detail = document.paths["/api/v1/incidents/{id}"]?.get as {
      parameters: Array<{ name: string; in: string; required: boolean }>;
      responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
    };

    expect(list.parameters).toEqual(
      expect.arrayContaining(
        [
          "limit",
          "cursor",
          "sort",
          "q",
          "from",
          "to",
          "stations",
          "ids",
          "types",
          "status",
          "bbox"
        ].map((name) => expect.objectContaining({ name, in: "query", required: false }))
      )
    );
    expect(detail.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "id", in: "path", required: true })])
    );
    expect(list.responses["200"]?.content?.["application/json"]?.schema).toBeDefined();
    expect(list.responses["400"]?.content?.["application/problem+json"]?.schema).toBeDefined();
    expect(detail.responses["404"]?.content?.["application/problem+json"]?.schema).toBeDefined();
  });

  it("documents the station list and detail routes", () => {
    const document = app.getOpenApiDocument();
    const list = document.paths["/api/v1/stations"]?.get as {
      parameters: Array<{ name: string; in: string }>;
    };
    const detail = document.paths["/api/v1/stations/{id}"]?.get as {
      parameters: Array<{ name: string; in: string; required: boolean }>;
    };

    expect(list.parameters).toEqual(
      expect.arrayContaining(
        ["limit", "page", "sort", "q", "key", "isOperative", "bbox"].map((name) =>
          expect.objectContaining({ name, in: "query" })
        )
      )
    );
    expect(detail.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "id", in: "path", required: true })])
    );
  });

  it("serves the document at /api/doc", async () => {
    const response = await app.fetch(new Request("http://localhost/api/doc"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(body).toEqual(app.getOpenApiDocument());
  });

  it("serves the Scalar reference at /api/reference", async () => {
    const response = await app.fetch(new Request("http://localhost/api/reference"));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("https://cdn.jsdelivr.net/npm/@scalar/api-reference");
    expect(html).toContain("/api/doc");
    expect(html).toContain("Emergencias CR API Reference");
    expect(html).toContain("@scalar/api-reference");
  });

  it("redirects /api to the reference", async () => {
    const response = await app.fetch(new Request("http://localhost/api"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/api/reference");
  });
});
