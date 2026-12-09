import {
  context as otelContext,
  defaultTextMapGetter,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
  type Tracer
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import {
  BatchSpanProcessor,
  BasicTracerProvider,
  SimpleSpanProcessor,
  type SpanExporter,
  type SpanProcessor
} from "@opentelemetry/sdk-trace-base";
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from "@opentelemetry/semantic-conventions";
import { ATTR_DEPLOYMENT_ENVIRONMENT_NAME } from "@opentelemetry/semantic-conventions/incubating";
import { readFileSync } from "node:fs";

import { normalizePath, type ApiContext, type Middleware } from "./http";

export type OtelOptions = {
  serviceName: string;
  environment?: string;
  endpoint?: string;
  spanExporter?: SpanExporter;
};

export type OtelRuntime = {
  middleware: Middleware;
  tracer: Tracer | null;
  shutdown: () => Promise<void>;
};

export type QueryablePool = {
  query(...args: unknown[]): unknown;
};

const SERVICE_VERSION = (
  JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;
const REQUEST_DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const REDACTED_HEADERS = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
  "x-api-key",
  "x-auth-token"
]);
const QUERY_TEXT_LIMIT = 500;
const INSTRUMENTED_POOL = Symbol.for("@emergenciascr/api.pg-pool-instrumented");
const propagator = new W3CTraceContextPropagator();

let contextManagerRegistered = false;

function ensureContextManager(): void {
  if (contextManagerRegistered) return;

  contextManagerRegistered = true;
  otelContext.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
}

function signalUrl(endpoint: string, signalPath: string): string {
  return `${endpoint.replace(/\/+$/, "")}${signalPath}`;
}

function headerCarrier(headers: Headers): Record<string, string> {
  const carrier: Record<string, string> = {};

  headers.forEach((value, name) => {
    carrier[name] = value;
  });

  return carrier;
}

function requestHeaderAttributes(headers: Headers): Attributes {
  const attributes: Attributes = {};

  headers.forEach((value, name) => {
    const header = name.toLowerCase();
    attributes[`http.request.header.${header}`] = REDACTED_HEADERS.has(header)
      ? "[REDACTED]"
      : value;
  });

  return attributes;
}

function apiVersionFor(context: ApiContext): "v1" | "legacy" | "meta" | null {
  const path = normalizePath(context.url.pathname);

  if (context.route?.hidden) return "legacy";
  if (path === "/api/v1" || path.startsWith("/api/v1/")) return "v1";
  if (
    path === "/api" ||
    path === "/api/health" ||
    path === "/api/doc" ||
    path === "/api/reference"
  ) {
    return "meta";
  }

  return null;
}

function bodySize(response: Response): number | null {
  const value = response.headers.get("content-length");

  if (value === null) return null;

  const size = Number(value);

  return Number.isFinite(size) && size >= 0 ? size : null;
}

function recordSpanError(span: Span, error: unknown): void {
  span.setStatus({
    code: SpanStatusCode.ERROR,
    message: error instanceof Error ? error.message : String(error)
  });
  span.recordException(error instanceof Error ? error : String(error));
}

export function endSpan(span: Span, error?: unknown): void {
  if (error !== undefined && error !== null) {
    recordSpanError(span, error);
  }

  span.end();
}

function normalizeSql(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function queryOperation(sql: string): string | null {
  const leading = /^[\s(]*([a-z]+)/i.exec(sql)?.[1]?.toUpperCase() ?? null;

  if (leading !== "WITH") return leading;

  return /\b(select|insert|update|delete)\b/i.exec(sql)?.[1]?.toUpperCase() ?? leading;
}

function queryTable(operation: string | null, sql: string): string | null {
  const pattern =
    operation === "INSERT"
      ? /\binto\s+("[^"]+"|[\w.]+)/i
      : operation === "UPDATE"
        ? /\bupdate\s+("[^"]+"|[\w.]+)/i
        : /\bfrom\s+("[^"]+"|[\w.]+)/i;
  const match = pattern.exec(sql);

  return match?.[1] ? match[1].replace(/"/g, "") : null;
}

function queryTextOf(args: readonly unknown[]): string | null {
  const first = args[0];

  if (typeof first === "string") return first;

  if (first !== null && typeof first === "object" && "text" in first) {
    const text = (first as { text?: unknown }).text;

    return typeof text === "string" ? text : null;
  }

  return null;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

export function instrumentPgPool<T extends QueryablePool>(pool: T, tracer: Tracer): T {
  const target = pool as T & { [INSTRUMENTED_POOL]?: boolean };

  if (target[INSTRUMENTED_POOL]) return pool;

  target[INSTRUMENTED_POOL] = true;

  const originalQuery = pool.query.bind(pool);

  target.query = function instrumentedQuery(...args: unknown[]): unknown {
    const text = queryTextOf(args);

    if (text === null) {
      return originalQuery(...args);
    }

    const sql = normalizeSql(text);
    const operation = queryOperation(sql);
    const table = queryTable(operation, sql);
    const attributes: Attributes = {
      "db.system": "postgresql",
      "db.query.text": sql.slice(0, QUERY_TEXT_LIMIT)
    };

    if (operation) attributes["db.operation.name"] = operation;
    if (table) attributes["db.collection.name"] = table;

    const span = tracer.startSpan(table && operation ? `${operation} ${table}` : "db.query", {
      kind: SpanKind.CLIENT,
      attributes
    });

    const callback = args.at(-1);

    if (typeof callback === "function") {
      args[args.length - 1] = (...callbackArgs: unknown[]) => {
        endSpan(span, callbackArgs[0]);
        return (callback as (...values: unknown[]) => unknown)(...callbackArgs);
      };

      try {
        return originalQuery(...args);
      } catch (error) {
        endSpan(span, error);
        throw error;
      }
    }

    let result: unknown;

    try {
      result = originalQuery(...args);
    } catch (error) {
      endSpan(span, error);
      throw error;
    }

    if (isPromiseLike(result)) {
      return result.then(
        (value) => {
          endSpan(span);
          return value;
        },
        (error: unknown) => {
          endSpan(span, error);
          throw error;
        }
      );
    }

    endSpan(span);

    return result;
  };

  return pool;
}

export function createOtel(options: OtelOptions): OtelRuntime {
  if (!options.endpoint && !options.spanExporter) {
    return {
      middleware: (_context, next) => next(),
      tracer: null,
      shutdown: () => Promise.resolve()
    };
  }

  ensureContextManager();

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: options.serviceName,
    [ATTR_SERVICE_VERSION]: SERVICE_VERSION,
    [ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: options.environment ?? process.env.NODE_ENV ?? "development"
  });

  const spanProcessors: SpanProcessor[] = [];

  if (options.endpoint) {
    spanProcessors.push(
      new BatchSpanProcessor(
        new OTLPTraceExporter({ url: signalUrl(options.endpoint, "/v1/traces") })
      )
    );
  }

  if (options.spanExporter) {
    spanProcessors.push(new SimpleSpanProcessor(options.spanExporter));
  }

  const tracerProvider = new BasicTracerProvider({ resource, spanProcessors });
  const meterProvider = new MeterProvider({
    resource,
    readers: options.endpoint
      ? [
          new PeriodicExportingMetricReader({
            exporter: new OTLPMetricExporter({ url: signalUrl(options.endpoint, "/v1/metrics") }),
            exportIntervalMillis: 60_000
          })
        ]
      : []
  });

  const tracer = tracerProvider.getTracer(options.serviceName, SERVICE_VERSION);
  const meter = meterProvider.getMeter(options.serviceName, SERVICE_VERSION);
  const requestDuration = meter.createHistogram("http.server.request.duration", {
    description: "Duration of inbound HTTP server requests.",
    unit: "s",
    advice: { explicitBucketBoundaries: REQUEST_DURATION_BUCKETS }
  });
  const activeRequests = meter.createUpDownCounter("http.server.active_requests", {
    description: "Inbound HTTP server requests currently in flight.",
    unit: "{request}"
  });
  const rateLimitRejected = meter.createCounter("api.rate_limit.rejected", {
    description: "Requests rejected by the rate limiter."
  });

  return {
    tracer,
    async middleware(requestContext, next) {
      const request = requestContext.request;
      const method = request.method;
      const parentContext = propagator.extract(
        otelContext.active(),
        headerCarrier(request.headers),
        defaultTextMapGetter
      );
      const attributes: Attributes = {
        "http.request.method": method,
        "url.path": requestContext.url.pathname,
        "client.address": requestContext.clientIp,
        ...requestHeaderAttributes(request.headers)
      };
      const userAgent = request.headers.get("user-agent");

      if (userAgent) {
        attributes["user_agent.original"] = userAgent;
      }

      if (requestContext.url.search.length > 1) {
        attributes["url.query"] = requestContext.url.search.slice(1);
      }

      const span = tracer.startSpan(
        `${method} ${requestContext.url.pathname}`,
        {
          kind: SpanKind.SERVER,
          attributes
        },
        parentContext
      );
      const spanContext = trace.setSpan(parentContext, span);
      const { traceId, spanId } = span.spanContext();

      requestContext.traceId = traceId;
      requestContext.spanId = spanId;

      return otelContext.with(spanContext, async () => {
        const startedAt = performance.now();

        activeRequests.add(1, { "http.request.method": method });

        try {
          const response = await next();
          const route = requestContext.route?.path ?? requestContext.url.pathname;
          const durationSeconds = (performance.now() - startedAt) / 1000;

          if (requestContext.route) {
            span.updateName(`${method} ${requestContext.route.path}`);
            span.setAttribute("http.route", requestContext.route.path);
          }

          const version = apiVersionFor(requestContext);
          const size = bodySize(response);

          if (version) span.setAttribute("api.version", version);
          if (size !== null) span.setAttribute("http.response.body.size", size);
          if (requestContext.rateLimitRemaining !== undefined) {
            span.setAttribute("rate_limit.remaining", requestContext.rateLimitRemaining);
          }

          span.setAttribute("http.response.status_code", response.status);

          if (requestContext.error !== undefined) {
            recordSpanError(span, requestContext.error);
          } else if (response.status >= 500) {
            span.setStatus({ code: SpanStatusCode.ERROR });
          }

          requestDuration.record(durationSeconds, {
            "http.request.method": method,
            "http.route": route,
            "http.response.status_code": response.status
          });

          if (response.status === 429) {
            rateLimitRejected.add(1, { "http.route": route });
          }

          return response;
        } catch (error) {
          recordSpanError(span, error);
          requestDuration.record((performance.now() - startedAt) / 1000, {
            "http.request.method": method,
            "http.route": requestContext.route?.path ?? requestContext.url.pathname
          });
          throw error;
        } finally {
          activeRequests.add(-1, { "http.request.method": method });
          span.end();
        }
      });
    },
    async shutdown() {
      await Promise.allSettled([tracerProvider.shutdown(), meterProvider.shutdown()]);
    }
  };
}
