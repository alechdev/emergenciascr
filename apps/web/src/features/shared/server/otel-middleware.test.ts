import { initOtel, type OtelRuntime } from "@emergenciascr/otel/sdk";
import { metrics, SpanKind, SpanStatusCode } from "@opentelemetry/api";
import {
  AggregationTemporality,
  DataPointType,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader
} from "@opentelemetry/sdk-metrics";
import { InMemorySpanExporter, type ReadableSpan } from "@opentelemetry/sdk-trace-base";
import { afterEach, describe, expect, it } from "vitest";

import { resolveWebRoute, type WebRouteKind } from "@/start";

import { serverFnName, traceServerFn, traceWebRequest } from "./otel-server";

const SERVER_FN_META = {
  name: "getStationProfile",
  filename: "src/features/stations/functions/get-station-profile.ts"
};

const ROUTE_CASES: Array<[pathname: string, route: string, kind: WebRouteKind]> = [
  ["/", "/", "page"],
  ["/estaciones", "/estaciones", "page"],
  ["/estaciones/", "/estaciones", "page"],
  ["/estaciones/rio-virilla", "/estaciones/$name", "page"],
  ["/estaciones/rio-virilla.md", "/estaciones/$name", "page"],
  ["/incidentes", "/incidentes", "page"],
  ["/incidentes/2026-01-01-deslizamiento", "/incidentes/$slug", "page"],
  ["/incidentes/2026-01-01-deslizamiento.md", "/incidentes/$slug", "page"],
  ["/_serverFn", "/_serverFn", "server_fn"],
  ["/_serverFn/4f9a1c", "/_serverFn", "server_fn"],
  ["/media/og", "/media/og", "media"],
  ["/media/incidents/42/og", "/media/incidents/$id/og", "media"],
  ["/media/incidents/42/map", "/media/incidents/$id/map", "media"],
  ["/media/incidents/42/map/original/7", "/media/incidents/$id/map/original/$version", "media"],
  ["/media/stations/rio-virilla/image", "/media/stations/$name/image", "media"],
  ["/media/stations/rio-virilla/image/original", "/media/stations/$name/image/original", "media"],
  ["/media/types/deslizamiento/image", "/media/types/$code/image", "media"],
  ["/media/types/deslizamiento/image/original", "/media/types/$code/image/original", "media"],
  ["/sitemap.xml", "/sitemap.xml", "sitemap"],
  ["/sitemap-pages.xml", "/sitemap-pages.xml", "sitemap"],
  ["/sitemap-incidents-2026-01.xml", "/sitemap-incidents-{$yearMonth}.xml", "sitemap"],
  ["/.well-known/api-catalog", "/.well-known/api-catalog", "other"],
  ["/algo-que-no-existe", "/*", "other"]
];

const runtimes: Array<{ otel: OtelRuntime; spanExporter: InMemorySpanExporter }> = [];

function setup() {
  const spanExporter = new InMemorySpanExporter();
  const otel = initOtel({
    serviceName: "web-test",
    serviceVersion: "0.0.0",
    environment: "test",
    spanExporter
  });
  const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricExporter,
    exportIntervalMillis: 3_600_000
  });
  const meterProvider = new MeterProvider({ readers: [metricReader] });

  metrics.disable();
  metrics.setGlobalMeterProvider(meterProvider);

  runtimes.push({ otel, spanExporter });

  return { metricExporter, metricReader, meterProvider, otel, spanExporter };
}

function request(pathname: string, init?: RequestInit): Request {
  return new Request(`http://localhost${pathname}`, init);
}

function runRequest(
  target: Request,
  handle: () => Promise<unknown> = () => Promise.resolve(undefined),
  response = new Response("ok")
) {
  return traceWebRequest(target, async () => {
    await handle();

    return {
      request: target,
      pathname: new URL(target.url).pathname,
      context: {},
      response
    };
  });
}

function findSpan(spans: readonly ReadableSpan[], name: string): ReadableSpan {
  const span = spans.find((candidate) => candidate.name === name);

  if (!span) throw new Error(`Missing span ${name}`);

  return span;
}

afterEach(async () => {
  metrics.disable();
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.otel.shutdown()));
});

describe("resolveWebRoute", () => {
  it.each(ROUTE_CASES)("classifies %s as %s", (pathname, route, kind) => {
    expect(resolveWebRoute(pathname)).toEqual({ route, kind });
  });
});

describe("serverFnName", () => {
  it("keeps the compiled server function name", () => {
    expect(serverFnName(SERVER_FN_META)).toBe("getStationProfile");
  });

  it("strips the generated handler suffix", () => {
    expect(
      serverFnName({ ...SERVER_FN_META, name: "getStationProfile_createServerFn_handler" })
    ).toBe("getStationProfile");
    expect(serverFnName({ ...SERVER_FN_META, name: "getStationProfile__executeServer" })).toBe(
      "getStationProfile"
    );
  });

  it("strips bundler and source suffixes", () => {
    expect(serverFnName({ ...SERVER_FN_META, name: "getStationProfile$1" })).toBe(
      "getStationProfile"
    );
    expect(
      serverFnName({
        ...SERVER_FN_META,
        name: "src/features/stations/functions/getStationProfile_createServerFn_handler$1"
      })
    ).toBe("getStationProfile");
  });

  it("falls back to the source file name", () => {
    expect(serverFnName({ name: "", filename: "src/routes/get-station.ts" })).toBe("get-station");
  });

  it("uses a stable fallback without metadata", () => {
    expect(serverFnName({ name: "", filename: "" })).toBe("unknown");
  });
});

describe("traceWebRequest", () => {
  it("creates a server span named after the resolved route", async () => {
    const { spanExporter } = setup();

    const response = await runRequest(
      request("/incidentes/2026-01-01-deslizamiento?utm=newsletter", {
        headers: {
          "cf-connecting-ip": "203.0.113.9",
          "user-agent": "vitest-agent"
        }
      }),
      undefined,
      new Response("ok", { headers: { "content-length": "2" } })
    );

    const span = spanExporter.getFinishedSpans()[0];

    expect(response.response.status).toBe(200);
    expect(span?.name).toBe("GET /incidentes/$slug");
    expect(span?.kind).toBe(SpanKind.SERVER);
    expect(span?.attributes["http.request.method"]).toBe("GET");
    expect(span?.attributes["http.route"]).toBe("/incidentes/$slug");
    expect(span?.attributes["url.path"]).toBe("/incidentes/2026-01-01-deslizamiento");
    expect(span?.attributes["url.query"]).toBe("utm=newsletter");
    expect(span?.attributes["web.kind"]).toBe("page");
    expect(span?.attributes["client.address"]).toBe("203.0.113.9");
    expect(span?.attributes["user_agent.original"]).toBe("vitest-agent");
    expect(span?.attributes["http.response.status_code"]).toBe(200);
    expect(span?.attributes["http.response.body.size"]).toBe(2);
  });

  it("uses the first forwarded address when Cloudflare is not in front", async () => {
    const { spanExporter } = setup();

    await runRequest(request("/", { headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.2" } }));
    await runRequest(request("/", { headers: { "x-real-ip": "10.0.0.1" } }));

    const spans = spanExporter.getFinishedSpans();

    expect(spans[0]?.attributes["client.address"]).toBe("198.51.100.7");
    expect(spans[1]?.attributes["client.address"]).toBe("10.0.0.1");
  });

  it("continues the W3C traceparent from the edge proxy", async () => {
    const { spanExporter } = setup();
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const parentSpanId = "00f067aa0ba902b7";

    await runRequest(
      request("/_serverFn/4f9a1c", {
        headers: { traceparent: `00-${traceId}-${parentSpanId}-01` }
      })
    );

    const span = spanExporter.getFinishedSpans()[0];

    expect(span?.name).toBe("GET /_serverFn");
    expect(span?.attributes["web.kind"]).toBe("server_fn");
    expect(span?.spanContext().traceId).toBe(traceId);
    expect(span?.parentSpanContext?.spanId).toBe(parentSpanId);
  });

  it("records every request header and redacts credentials", async () => {
    const { spanExporter } = setup();

    await runRequest(
      request("/media/og", {
        headers: {
          authorization: "Bearer super-secret",
          cookie: "session=abc",
          "proxy-authorization": "Basic abc",
          "x-api-key": "key-123",
          "x-auth-token": "token-456",
          "cf-ray": "8f1c9a2b3c4d-NRT"
        }
      })
    );

    const span = spanExporter.getFinishedSpans()[0];

    expect(span?.attributes["web.kind"]).toBe("media");
    expect(span?.attributes["http.request.header.authorization"]).toBe("[REDACTED]");
    expect(span?.attributes["http.request.header.cookie"]).toBe("[REDACTED]");
    expect(span?.attributes["http.request.header.proxy-authorization"]).toBe("[REDACTED]");
    expect(span?.attributes["http.request.header.x-api-key"]).toBe("[REDACTED]");
    expect(span?.attributes["http.request.header.x-auth-token"]).toBe("[REDACTED]");
    expect(span?.attributes["http.request.header.cf-ray"]).toBe("8f1c9a2b3c4d-NRT");
  });

  it("marks failures as errors", async () => {
    const { spanExporter } = setup();

    await runRequest(
      request("/estaciones/rio-virilla"),
      undefined,
      new Response("nope", { status: 502 })
    );
    await expect(
      traceWebRequest(request("/"), async () => {
        throw new Error("kaboom");
      })
    ).rejects.toThrow("kaboom");

    const spans = spanExporter.getFinishedSpans();

    expect(spans[0]?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans[1]?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans[1]?.status.message).toBe("kaboom");
    expect(spans[1]?.events.some((event) => event.name === "exception")).toBe(true);
  });
});

describe("traceServerFn", () => {
  it("nests server function spans under the http span", async () => {
    const { spanExporter } = setup();

    await runRequest(request("/estaciones/rio-virilla"), () =>
      traceServerFn({
        serverFnMeta: SERVER_FN_META,
        method: "GET",
        mode: "ssr",
        call: () => Promise.resolve({ ok: true })
      })
    );

    const spans = spanExporter.getFinishedSpans();
    const http = findSpan(spans, "GET /estaciones/$name");
    const serverFn = findSpan(spans, "serverFn getStationProfile");

    expect(http.kind).toBe(SpanKind.SERVER);
    expect(serverFn.kind).toBe(SpanKind.INTERNAL);
    expect(serverFn.attributes["server_fn.name"]).toBe("getStationProfile");
    expect(serverFn.attributes["server_fn.mode"]).toBe("ssr");
    expect(serverFn.attributes["server_fn.method"]).toBe("GET");
    expect(serverFn.parentSpanContext?.spanId).toBe(http.spanContext().spanId);
  });

  it("tags the parent http span with the server function name for rpc calls", async () => {
    const { spanExporter } = setup();

    await runRequest(request("/_serverFn/abc"), () =>
      traceServerFn({
        serverFnMeta: SERVER_FN_META,
        method: "GET",
        mode: "rpc",
        call: () => Promise.resolve({ ok: true })
      })
    );

    const spans = spanExporter.getFinishedSpans();

    expect(findSpan(spans, "serverFn getStationProfile").attributes["server_fn.mode"]).toBe("rpc");
    expect(findSpan(spans, "GET /_serverFn").attributes["server_fn.name"]).toBe(
      "getStationProfile"
    );
  });

  it("records histogram metrics per server function", async () => {
    const { metricExporter, metricReader } = setup();

    await traceServerFn({
      serverFnMeta: SERVER_FN_META,
      method: "POST",
      mode: "rpc",
      call: () => Promise.resolve("ok")
    });

    await traceServerFn({
      serverFnMeta: SERVER_FN_META,
      method: "POST",
      mode: "rpc",
      call: () => Promise.reject(new Error("boom"))
    }).catch(() => undefined);

    await metricReader.forceFlush();

    const metricsData = metricExporter
      .getMetrics()
      .flatMap((resource) => resource.scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .filter((metric) => metric.descriptor.name === "web.server_fn.duration");
    const histogram = metricsData[0];

    expect(metricsData).toHaveLength(1);
    expect(histogram?.descriptor.unit).toBe("s");

    if (!histogram || histogram.dataPointType !== DataPointType.HISTOGRAM) {
      throw new Error("Missing server function duration histogram");
    }

    const dataPoints = [...histogram.dataPoints].sort((left, right) =>
      String(left.attributes["server_fn.status"]).localeCompare(
        String(right.attributes["server_fn.status"])
      )
    );

    expect(dataPoints.map((point) => point.attributes)).toEqual([
      {
        "server_fn.name": "getStationProfile",
        "server_fn.method": "POST",
        "server_fn.mode": "rpc",
        "server_fn.status": "error"
      },
      {
        "server_fn.name": "getStationProfile",
        "server_fn.method": "POST",
        "server_fn.mode": "rpc",
        "server_fn.status": "ok"
      }
    ]);

    const buckets = dataPoints[0]?.value.buckets;

    expect(buckets?.boundaries).toEqual([0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]);
    expect(buckets?.counts).toHaveLength(12);
  });

  it("records thrown server functions as errors", async () => {
    const { spanExporter } = setup();

    await runRequest(request("/incidentes"), async () => {
      await expect(
        traceServerFn({
          serverFnMeta: SERVER_FN_META,
          method: "GET",
          mode: "ssr",
          call: () => Promise.reject(new Error("kaboom"))
        })
      ).rejects.toThrow("kaboom");
    });

    const span = findSpan(spanExporter.getFinishedSpans(), "serverFn getStationProfile");

    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.status.message).toBe("kaboom");
    expect(span.events.some((event) => event.name === "exception")).toBe(true);
  });
});
