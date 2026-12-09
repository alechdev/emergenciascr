import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor
} from "@opentelemetry/sdk-trace-base";
import { describe, expect, it } from "vitest";

import { createHttpTelemetry, extractClientAddress, requestHeaderAttributes } from "../src/http";

function setup() {
  const exporter = new InMemorySpanExporter();
  const tracerProvider = new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(exporter)]
  });
  const meterProvider = new MeterProvider();
  const telemetry = createHttpTelemetry(
    tracerProvider.getTracer("otel-test"),
    meterProvider.getMeter("otel-test")
  );

  return { exporter, telemetry };
}

describe("requestHeaderAttributes", () => {
  it("records headers and redacts credentials", () => {
    const attributes = requestHeaderAttributes(
      new Headers({
        authorization: "Bearer super-secret",
        cookie: "session=abc",
        "proxy-authorization": "Basic abc",
        "x-api-key": "key-123",
        "x-auth-token": "token-456",
        "cf-ray": "8f1c9a2b3c4d-NRT"
      })
    );

    expect(attributes["http.request.header.authorization"]).toBe("[REDACTED]");
    expect(attributes["http.request.header.cookie"]).toBe("[REDACTED]");
    expect(attributes["http.request.header.proxy-authorization"]).toBe("[REDACTED]");
    expect(attributes["http.request.header.x-api-key"]).toBe("[REDACTED]");
    expect(attributes["http.request.header.x-auth-token"]).toBe("[REDACTED]");
    expect(attributes["http.request.header.cf-ray"]).toBe("8f1c9a2b3c4d-NRT");
  });
});

describe("extractClientAddress", () => {
  it("prefers cloudflare, then forwarded and real addresses", () => {
    expect(
      extractClientAddress(
        new Headers({
          "cf-connecting-ip": "203.0.113.9",
          "x-forwarded-for": "198.51.100.7, 10.0.0.2",
          "x-real-ip": "10.0.0.1"
        })
      )
    ).toBe("203.0.113.9");
    expect(extractClientAddress(new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.2" }))).toBe(
      "198.51.100.7"
    );
    expect(extractClientAddress(new Headers({ "x-real-ip": "10.0.0.1" }))).toBe("10.0.0.1");
    expect(extractClientAddress(new Headers())).toBeNull();
  });
});

describe("traceHttpRequest", () => {
  it("creates a server span with response details", async () => {
    const { exporter, telemetry } = setup();

    const response = await telemetry.traceHttpRequest(
      new Request("http://localhost/incidentes/42", {
        headers: {
          "user-agent": "vitest-agent",
          "cf-connecting-ip": "203.0.113.9"
        }
      }),
      {
        route: "/incidentes/:slug",
        attributes: {
          "http.route": "/incidentes/:slug",
          "url.path": "/incidentes/42",
          "web.kind": "page"
        },
        handle: () => Promise.resolve(new Response("ok", { headers: { "content-length": "2" } }))
      }
    );

    const span = exporter.getFinishedSpans()[0];

    expect(response.status).toBe(200);
    expect(span?.name).toBe("GET /incidentes/:slug");
    expect(span?.kind).toBe(SpanKind.SERVER);
    expect(span?.attributes["http.request.method"]).toBe("GET");
    expect(span?.attributes["http.route"]).toBe("/incidentes/:slug");
    expect(span?.attributes["web.kind"]).toBe("page");
    expect(span?.attributes["http.response.status_code"]).toBe(200);
    expect(span?.attributes["http.response.body.size"]).toBe(2);
  });

  it("continues the W3C traceparent", async () => {
    const { exporter, telemetry } = setup();
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const parentSpanId = "00f067aa0ba902b7";

    await telemetry.traceHttpRequest(
      new Request("http://localhost/_serverFn/abc", {
        headers: { traceparent: `00-${traceId}-${parentSpanId}-01` }
      }),
      { route: "/_serverFn", handle: () => Promise.resolve(new Response("ok")) }
    );

    const span = exporter.getFinishedSpans()[0];

    expect(span?.spanContext().traceId).toBe(traceId);
    expect(span?.parentSpanContext?.spanId).toBe(parentSpanId);
  });

  it("supports extracting the response from a wrapped result", async () => {
    const { exporter, telemetry } = setup();

    const result = await telemetry.traceHttpRequest(new Request("http://localhost/estaciones"), {
      route: "/estaciones",
      handle: () => Promise.resolve({ response: new Response("ok", { status: 201 }) }),
      getResponse: (value) => value.response
    });

    expect(result.response.status).toBe(201);
    expect(exporter.getFinishedSpans()[0]?.attributes["http.response.status_code"]).toBe(201);
  });

  it("records 5xx responses and thrown errors", async () => {
    const { exporter, telemetry } = setup();

    await telemetry.traceHttpRequest(new Request("http://localhost/boom"), {
      route: "/boom",
      handle: () => Promise.resolve(new Response("nope", { status: 502 }))
    });
    await expect(
      telemetry.traceHttpRequest(new Request("http://localhost/throw"), {
        route: "/throw",
        handle: () => {
          throw new Error("kaboom");
        }
      })
    ).rejects.toThrow("kaboom");

    const spans = exporter.getFinishedSpans();

    expect(spans[0]?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans[1]?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans[1]?.status.message).toBe("kaboom");
    expect(spans[1]?.events.some((event) => event.name === "exception")).toBe(true);
  });

  it("lets finalize rename the span and report the final route", async () => {
    const { exporter, telemetry } = setup();

    await telemetry.traceHttpRequest(new Request("http://localhost/api/v1/echo/7"), {
      route: "/api/v1/echo/7",
      handle: () => Promise.resolve(new Response("ok")),
      finalize(span, response) {
        span.updateName(`GET /api/v1/echo/:id`);
        span.setAttribute("http.route", "/api/v1/echo/:id");
        span.setAttribute("http.response.status_code", response.status);

        return "/api/v1/echo/:id";
      }
    });

    const span = exporter.getFinishedSpans()[0];

    expect(span?.name).toBe("GET /api/v1/echo/:id");
    expect(span?.attributes["http.route"]).toBe("/api/v1/echo/:id");
  });

  it("includes metricAttributes on duration histogram records", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const exporter = new InMemorySpanExporter();
    const tracerProvider = new BasicTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)]
    });
    const fakeMeter = {
      createHistogram: () => ({
        record: (_value: number, attrs?: Record<string, unknown>) => {
          if (attrs) recorded.push(attrs);
        }
      }),
      createUpDownCounter: () => ({
        add: () => {}
      })
    };
    const telemetry = createHttpTelemetry(
      tracerProvider.getTracer("otel-test"),
      fakeMeter as unknown as Parameters<typeof createHttpTelemetry>[1]
    );

    await telemetry.traceHttpRequest(new Request("http://localhost/"), {
      route: "/",
      metricAttributes: { "web.kind": "page" },
      handle: () => Promise.resolve(new Response("ok"))
    });

    await expect(
      telemetry.traceHttpRequest(new Request("http://localhost/boom"), {
        route: "/boom",
        metricAttributes: { "web.kind": "media" },
        handle: () => Promise.reject(new Error("fail"))
      })
    ).rejects.toThrow("fail");

    expect(recorded).toEqual([
      {
        "web.kind": "page",
        "http.request.method": "GET",
        "http.route": "/",
        "http.response.status_code": 200
      },
      {
        "web.kind": "media",
        "http.request.method": "GET",
        "http.route": "/boom"
      }
    ]);
  });
});
