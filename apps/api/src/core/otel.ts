import { createHttpTelemetry, requestHeaderAttributes } from "@emergenciascr/otel/http";
import { instrumentPgPool, type QueryablePool } from "@emergenciascr/otel/pg";
import { initOtel } from "@emergenciascr/otel/sdk";
import { recordSpanError } from "@emergenciascr/otel/span";
import { trace, type Attributes, type Span, type Tracer } from "@opentelemetry/api";
import { readFileSync } from "node:fs";

import { normalizePath, type ApiContext, type Middleware } from "./http";

import type { SpanExporter } from "@opentelemetry/sdk-trace-base";

export { instrumentPgPool, type QueryablePool };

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

const SERVICE_VERSION = (
  JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;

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

export function endSpan(span: Span, error?: unknown): void {
  if (error !== undefined && error !== null) {
    recordSpanError(span, error);
  }

  span.end();
}

export function createOtel(options: OtelOptions): OtelRuntime {
  const otel = initOtel({
    serviceName: options.serviceName,
    serviceVersion: SERVICE_VERSION,
    environment: options.environment ?? process.env.NODE_ENV ?? "development",
    endpoint: options.endpoint,
    spanExporter: options.spanExporter
  });

  if (!otel.enabled) {
    return {
      middleware: (_context, next) => next(),
      tracer: null,
      shutdown: otel.shutdown
    };
  }

  const http = createHttpTelemetry(otel.tracer, otel.meter);
  const rateLimitRejected = otel.meter.createCounter("api.rate_limit.rejected", {
    description: "Requests rejected by the rate limiter."
  });

  return {
    tracer: otel.tracer,
    middleware(requestContext, next) {
      const { request, url } = requestContext;
      const userAgent = request.headers.get("user-agent");
      const attributes: Attributes = {
        "url.path": url.pathname,
        "client.address": requestContext.clientIp,
        ...requestHeaderAttributes(request.headers)
      };

      if (userAgent) attributes["user_agent.original"] = userAgent;
      if (url.search.length > 1) attributes["url.query"] = url.search.slice(1);

      return http.traceHttpRequest(request, {
        route: url.pathname,
        attributes,
        handle: async () => {
          const activeSpan = trace.getActiveSpan();

          if (activeSpan) {
            const { traceId, spanId } = activeSpan.spanContext();

            requestContext.traceId = traceId;
            requestContext.spanId = spanId;
          }

          return next();
        },
        finalize(span, response) {
          const route = requestContext.route?.path ?? url.pathname;

          if (requestContext.route) {
            span.updateName(`${request.method} ${requestContext.route.path}`);
            span.setAttribute("http.route", requestContext.route.path);
          }

          const version = apiVersionFor(requestContext);

          if (version) span.setAttribute("api.version", version);
          if (requestContext.rateLimitRemaining !== undefined) {
            span.setAttribute("rate_limit.remaining", requestContext.rateLimitRemaining);
          }
          if (requestContext.error !== undefined) recordSpanError(span, requestContext.error);
          if (response.status === 429) rateLimitRejected.add(1, { "http.route": route });

          return route;
        }
      });
    },
    shutdown: otel.shutdown
  };
}
