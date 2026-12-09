import {
  createHttpTelemetry,
  extractClientAddress,
  requestHeaderAttributes
} from "@emergenciascr/otel/http";
import { REQUEST_DURATION_BUCKETS, recordSpanError } from "@emergenciascr/otel/span";
import {
  metrics,
  SpanKind,
  trace,
  type Attributes,
  type Histogram,
  type MeterProvider,
  type Tracer,
  type TracerProvider
} from "@opentelemetry/api";
import { getRequestHeader } from "@tanstack/react-start/server";

import { resolveWebRoute } from "@/start";

import type { Method, ServerFnMeta } from "@tanstack/react-start";

const INSTRUMENTATION_NAME = "emergenciascr-web";
const SERVER_FN_DURATION = "web.server_fn.duration";
const SERVER_FN_SPAN_PREFIX = "serverFn ";
const SERVER_FN_NAME_FALLBACK = "unknown";
const SERVER_FN_BUNDLER_SUFFIX = /\$\d+$/;

export type ServerFnMode = "rpc" | "ssr";

export type ServerFnTraceOptions<T> = {
  serverFnMeta: Pick<ServerFnMeta, "name" | "filename">;
  method: Method;
  mode: ServerFnMode;
  call: () => Promise<T>;
};

type HttpInstruments = {
  telemetry: ReturnType<typeof createHttpTelemetry>;
  tracerProvider: TracerProvider;
  meterProvider: MeterProvider;
};

type ServerFnInstruments = {
  tracer: Tracer;
  duration: Histogram;
  tracerProvider: TracerProvider;
  meterProvider: MeterProvider;
};

let httpInstruments: HttpInstruments | null = null;
let serverFnInstruments: ServerFnInstruments | null = null;

function httpTelemetry(): ReturnType<typeof createHttpTelemetry> {
  const tracerProvider = trace.getTracerProvider();
  const meterProvider = metrics.getMeterProvider();

  if (
    httpInstruments &&
    httpInstruments.tracerProvider === tracerProvider &&
    httpInstruments.meterProvider === meterProvider
  ) {
    return httpInstruments.telemetry;
  }

  httpInstruments = {
    telemetry: createHttpTelemetry(
      tracerProvider.getTracer(INSTRUMENTATION_NAME),
      meterProvider.getMeter(INSTRUMENTATION_NAME)
    ),
    tracerProvider,
    meterProvider
  };

  return httpInstruments.telemetry;
}

function instruments(): ServerFnInstruments {
  const tracerProvider = trace.getTracerProvider();
  const meterProvider = metrics.getMeterProvider();

  if (
    serverFnInstruments &&
    serverFnInstruments.tracerProvider === tracerProvider &&
    serverFnInstruments.meterProvider === meterProvider
  ) {
    return serverFnInstruments;
  }

  serverFnInstruments = {
    tracer: tracerProvider.getTracer(INSTRUMENTATION_NAME),
    duration: meterProvider.getMeter(INSTRUMENTATION_NAME).createHistogram(SERVER_FN_DURATION, {
      description: "Duration of TanStack Start server function invocations.",
      unit: "s",
      advice: { explicitBucketBoundaries: REQUEST_DURATION_BUCKETS }
    }),
    tracerProvider,
    meterProvider
  };

  return serverFnInstruments;
}

export function serverFnMode(): ServerFnMode {
  try {
    return getRequestHeader("x-tsr-serverFn") === "true" ? "rpc" : "ssr";
  } catch {
    return "ssr";
  }
}

function stripServerFnSource(raw: string): string {
  const base = raw.trim().split(/[\\/]/).pop() ?? "";
  let name = base.replace(/\.(?:[cm]?[jt]sx?)$/i, "");

  for (let pass = 0; pass < 2; pass += 1) {
    name = name
      .replace(SERVER_FN_BUNDLER_SUFFIX, "")
      .replace(/(?:__executeServer|_createServerFn_handler)$/, "");
  }

  return name.trim();
}

export function serverFnName(serverFnMeta: Pick<ServerFnMeta, "name" | "filename">): string {
  const fromName = stripServerFnSource(serverFnMeta.name);

  if (fromName) return fromName;

  return stripServerFnSource(serverFnMeta.filename) || SERVER_FN_NAME_FALLBACK;
}

export function traceWebRequest<T extends { response: Response }>(
  request: Request,
  next: () => Promise<T>
): Promise<T> {
  const url = new URL(request.url);
  const { route, kind } = resolveWebRoute(url.pathname);
  const attributes: Attributes = {
    "http.route": route,
    "url.path": url.pathname,
    "web.kind": kind,
    ...requestHeaderAttributes(request.headers)
  };
  const clientAddress = extractClientAddress(request.headers);
  const userAgent = request.headers.get("user-agent");

  if (clientAddress) attributes["client.address"] = clientAddress;
  if (userAgent) attributes["user_agent.original"] = userAgent;
  if (url.search.length > 1) attributes["url.query"] = url.search.slice(1);

  return httpTelemetry().traceHttpRequest(request, {
    route,
    attributes,
    metricAttributes: { "web.kind": kind },
    handle: next,
    getResponse: (result) => result.response
  });
}

export async function traceServerFn<T>({
  serverFnMeta,
  method,
  mode,
  call
}: ServerFnTraceOptions<T>): Promise<T> {
  const name = serverFnName(serverFnMeta);
  const { tracer, duration } = instruments();
  const attributes: Attributes = {
    "server_fn.name": name,
    "server_fn.method": method,
    "server_fn.mode": mode
  };

  if (mode === "rpc") {
    trace.getActiveSpan()?.setAttribute("server_fn.name", name);
  }

  const startedAt = performance.now();

  return tracer.startActiveSpan(
    `${SERVER_FN_SPAN_PREFIX}${name}`,
    { kind: SpanKind.INTERNAL, attributes },
    async (span) => {
      try {
        const result = await call();

        duration.record((performance.now() - startedAt) / 1000, {
          ...attributes,
          "server_fn.status": "ok"
        });

        return result;
      } catch (error) {
        recordSpanError(span, error);
        duration.record((performance.now() - startedAt) / 1000, {
          ...attributes,
          "server_fn.status": "error"
        });
        throw error;
      } finally {
        span.end();
      }
    }
  );
}
