import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter, type ReadableSpan } from "@opentelemetry/sdk-trace-base";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { instrumentPgPool, type QueryablePool } from "../src/core/otel";
import { defineRoute } from "../src/core/route";
import { createTestApp } from "./helpers";

import type { RequestLogEntry } from "../src/core/log";

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as { version: string };

function createPool(): QueryablePool {
  return {
    query: () => Promise.resolve({ rows: [{ id: 1 }] })
  };
}

function setup(options: { pool?: QueryablePool } = {}) {
  const exporter = new InMemorySpanExporter();
  const entries: RequestLogEntry[] = [];
  const routes = [
    defineRoute({
      method: "GET",
      path: "/api/v1/echo/:id",
      summary: "Echo",
      params: z.object({ id: z.string() }),
      responses: { 200: { description: "Echo" } },
      async handler(context) {
        if (options.pool) {
          await options.pool.query("select * from incidents where id = $1", [42]);
        }

        return context.json({ id: context.params.id, payload: "x".repeat(2048) });
      }
    })
  ];
  const app = createTestApp(routes, {
    logger: (entry) => entries.push(entry),
    otel: {
      serviceName: "api-test",
      environment: "test",
      spanExporter: exporter
    }
  });

  return { app, exporter, entries };
}

function serverSpan(spans: readonly ReadableSpan[]): ReadableSpan {
  const span = spans.find((candidate) => candidate.kind === SpanKind.SERVER);

  if (!span) throw new Error("Missing server span");

  return span;
}

function childSpans(spans: readonly ReadableSpan[], parent: ReadableSpan): ReadableSpan[] {
  return spans.filter(
    (candidate) =>
      candidate !== parent && candidate.spanContext().traceId === parent.spanContext().traceId
  );
}

describe("otel http tracing", () => {
  it("creates a server span named after the route template", async () => {
    const { app, exporter } = setup();

    const response = await app.fetch(
      new Request("http://localhost/api/v1/echo/7?include=details", {
        headers: { "user-agent": "vitest-agent" }
      })
    );

    expect(response.status).toBe(200);

    const span = serverSpan(exporter.getFinishedSpans());

    expect(span.name).toBe("GET /api/v1/echo/:id");
    expect(span.kind).toBe(SpanKind.SERVER);
    expect(span.attributes["http.route"]).toBe("/api/v1/echo/:id");
    expect(span.attributes["http.request.method"]).toBe("GET");
    expect(span.attributes["http.response.status_code"]).toBe(200);
    expect(span.attributes["url.path"]).toBe("/api/v1/echo/7");
    expect(span.attributes["url.query"]).toBe("include=details");
    expect(span.attributes["api.version"]).toBe("v1");
    expect(span.attributes["user_agent.original"]).toBe("vitest-agent");
    expect(span.attributes["rate_limit.remaining"]).toBe(99);
    expect(span.resource.attributes["service.name"]).toBe("api-test");
    expect(span.resource.attributes["service.version"]).toBe(packageJson.version);
    expect(span.resource.attributes["deployment.environment.name"]).toBe("test");
  });

  it("buckets unmatched routes under /* while preserving url.path", async () => {
    const { app, exporter } = setup();

    await app.fetch(new Request("http://localhost/api/v1/missing/9"));

    const span = serverSpan(exporter.getFinishedSpans());

    expect(span.name).toBe("GET /*");
    expect(span.attributes["http.route"]).toBe("/*");
    expect(span.attributes["url.path"]).toBe("/api/v1/missing/9");
    expect(span.attributes["http.response.status_code"]).toBe(404);
  });

  it("records the response content length", async () => {
    const exporter = new InMemorySpanExporter();
    const routes = [
      defineRoute({
        method: "GET",
        path: "/api/v1/sized",
        summary: "Sized",
        responses: { 200: { description: "Sized" } },
        handler() {
          return new Response("ok", { headers: { "content-length": "2" } });
        }
      })
    ];
    const app = createTestApp(routes, {
      otel: { serviceName: "api-test", environment: "test", spanExporter: exporter }
    });

    await app.fetch(new Request("http://localhost/api/v1/sized"));

    const span = serverSpan(exporter.getFinishedSpans());

    expect(span.attributes["http.response.body.size"]).toBe(2);
  });

  it("tags meta and legacy routes with an api version", async () => {
    const exporter = new InMemorySpanExporter();
    const routes = [
      defineRoute({
        method: "GET",
        path: "/api/legacy",
        hidden: true,
        summary: "Legacy",
        responses: { 200: { description: "Legacy" } },
        handler: (context) => context.json({ ok: true })
      })
    ];
    const app = createTestApp(routes, {
      otel: { serviceName: "api-test", environment: "test", spanExporter: exporter }
    });

    await app.fetch(new Request("http://localhost/api/legacy"));
    await app.fetch(new Request("http://localhost/api/doc"));

    const spans = exporter.getFinishedSpans().filter((span) => span.kind === SpanKind.SERVER);

    expect(spans[0]?.attributes["api.version"]).toBe("legacy");
    expect(spans[1]?.attributes["api.version"]).toBe("meta");
  });

  it("continues the W3C traceparent from the edge proxy", async () => {
    const { app, exporter } = setup();
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const parentSpanId = "00f067aa0ba902b7";

    await app.fetch(
      new Request("http://localhost/api/v1/echo/1", {
        headers: { traceparent: `00-${traceId}-${parentSpanId}-01` }
      })
    );

    const span = serverSpan(exporter.getFinishedSpans());

    expect(span.spanContext().traceId).toBe(traceId);
    expect(span.parentSpanContext?.spanId).toBe(parentSpanId);
  });

  it("records every request header and redacts credentials", async () => {
    const { app, exporter } = setup();

    await app.fetch(
      new Request("http://localhost/api/v1/echo/3", {
        headers: {
          authorization: "Bearer super-secret",
          cookie: "session=abc",
          "cf-connecting-ip": "203.0.113.9",
          "cf-ray": "8f1c9a2b3c4d-NRT",
          "x-api-key": "key-123"
        }
      })
    );

    const span = serverSpan(exporter.getFinishedSpans());

    expect(span.attributes["http.request.header.authorization"]).toBe("[REDACTED]");
    expect(span.attributes["http.request.header.cookie"]).toBe("[REDACTED]");
    expect(span.attributes["http.request.header.x-api-key"]).toBe("[REDACTED]");
    expect(span.attributes["http.request.header.cf-connecting-ip"]).toBe("203.0.113.9");
    expect(span.attributes["http.request.header.cf-ray"]).toBe("8f1c9a2b3c4d-NRT");
    expect(span.attributes["client.address"]).toBe("203.0.113.9");
  });

  it("nests rate limit, compression and database spans under the server span", async () => {
    const pool = createPool();
    const { app, exporter } = setup({ pool });

    if (!app.telemetry.tracer) throw new Error("Tracing is disabled");

    instrumentPgPool(pool, app.telemetry.tracer);

    await app.fetch(
      new Request("http://localhost/api/v1/echo/5", {
        headers: { "accept-encoding": "br" }
      })
    );

    const spans = exporter.getFinishedSpans();
    const parent = serverSpan(spans);
    const children = childSpans(spans, parent);
    const rateLimit = children.find((span) => span.name === "rate-limit.check");
    const compression = children.find((span) => span.name === "http.compress");
    const query = children.find((span) => span.name === "SELECT incidents");

    expect(rateLimit?.kind).toBe(SpanKind.CLIENT);
    expect(rateLimit?.attributes["db.system"]).toBe("memory");
    expect(rateLimit?.attributes["rate_limit.allowed"]).toBe(true);
    expect(rateLimit?.attributes["rate_limit.limit"]).toBe(100);
    expect(rateLimit?.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);

    expect(compression?.kind).toBe(SpanKind.INTERNAL);
    expect(compression?.attributes["http.compression.encoding"]).toBe("br");
    expect(compression?.attributes["http.compression.raw_bytes"]).toBeGreaterThan(1_024);
    expect(compression?.attributes["http.compression.encoded_bytes"]).toBeGreaterThan(0);
    expect(compression?.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);

    expect(query?.kind).toBe(SpanKind.CLIENT);
    expect(query?.attributes["db.system"]).toBe("postgresql");
    expect(query?.attributes["db.operation.name"]).toBe("SELECT");
    expect(query?.attributes["db.query.text"]).toBe("select * from incidents where id = $1");
    expect(query?.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);

    for (const child of [rateLimit, compression, query]) {
      expect(child?.spanContext().traceId).toBe(parent.spanContext().traceId);
    }
  });

  it("correlates the JSON request log with the server span", async () => {
    const { app, exporter, entries } = setup();

    await app.fetch(new Request("http://localhost/api/v1/echo/11"));

    const span = serverSpan(exporter.getFinishedSpans());
    const entry = entries[0];

    expect(entry?.traceId).toBe(span.spanContext().traceId);
    expect(entry?.spanId).toBe(span.spanContext().spanId);
  });

  it("marks failure spans as errors", async () => {
    const exporter = new InMemorySpanExporter();
    const routes = [
      defineRoute({
        method: "GET",
        path: "/api/v1/boom",
        summary: "Boom",
        responses: { 500: { description: "Boom" } },
        handler() {
          throw new Error("kaboom");
        }
      })
    ];
    const app = createTestApp(routes, {
      otel: { serviceName: "api-test", environment: "test", spanExporter: exporter }
    });

    const response = await app.fetch(new Request("http://localhost/api/v1/boom"));
    const span = serverSpan(exporter.getFinishedSpans());

    expect(response.status).toBe(500);
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.status.message).toBe("kaboom");
    expect(span.events.some((event) => event.name === "exception")).toBe(true);
  });
});

describe("instrumentPgPool", () => {
  it("ends the query span for callback-style invocations", async () => {
    const exporter = new InMemorySpanExporter();
    const app = createTestApp([], {
      otel: { serviceName: "api-test", environment: "test", spanExporter: exporter }
    });

    if (!app.telemetry.tracer) throw new Error("Tracing is disabled");

    const pool: QueryablePool = {
      query(...args) {
        const callback = args.at(-1);

        if (typeof callback === "function") {
          (callback as (error: Error | null, result: unknown) => void)(null, { rowCount: 1 });
        }

        return undefined;
      }
    };

    instrumentPgPool(pool, app.telemetry.tracer);

    await new Promise<void>((resolve) => {
      pool.query("update incidents set address = $1 where id = $2", ["x", 1], () => resolve());
    });

    const spans = exporter.getFinishedSpans();

    expect(spans).toHaveLength(1);
    expect(spans[0]?.name).toBe("UPDATE incidents");
    expect(spans[0]?.attributes["db.operation.name"]).toBe("UPDATE");
    expect(spans[0]?.attributes["db.query.text"]).toBe(
      "update incidents set address = $1 where id = $2"
    );
    expect(spans[0]?.status.code).toBe(SpanStatusCode.UNSET);
  });
});
