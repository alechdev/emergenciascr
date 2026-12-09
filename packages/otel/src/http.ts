import {
  context as otelContext,
  defaultTextMapGetter,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Meter,
  type Span,
  type Tracer
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";

import { REQUEST_DURATION_BUCKETS, recordSpanError } from "./span";

export type HttpRequestTraceOptions<T> = {
  route: string;
  attributes?: Attributes;
  metricAttributes?: Attributes;
  handle: () => Promise<T>;
  getResponse?: (result: T) => Response;
  finalize?: (span: Span, response: Response) => string | undefined;
};

export type HttpTelemetry = {
  traceHttpRequest: <T>(request: Request, options: HttpRequestTraceOptions<T>) => Promise<T>;
};

const REDACTED_HEADERS = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
  "x-api-key",
  "x-auth-token"
]);
const propagator = new W3CTraceContextPropagator();

function headerCarrier(headers: Headers): Record<string, string> {
  const carrier: Record<string, string> = {};

  headers.forEach((value, name) => {
    carrier[name] = value;
  });

  return carrier;
}

function firstHeaderValue(headers: Headers, name: string): string | null {
  const value = headers.get(name)?.split(",")[0]?.trim();

  return value ? value : null;
}

function bodySize(response: Response): number | null {
  const value = response.headers.get("content-length");

  if (value === null) return null;

  const size = Number(value);

  return Number.isFinite(size) && size >= 0 ? size : null;
}

export function extractParentContext(headers: Headers): Context {
  return propagator.extract(otelContext.active(), headerCarrier(headers), defaultTextMapGetter);
}

export function extractClientAddress(headers: Headers): string | null {
  return (
    firstHeaderValue(headers, "cf-connecting-ip") ??
    firstHeaderValue(headers, "x-forwarded-for") ??
    firstHeaderValue(headers, "x-real-ip")
  );
}

export function requestHeaderAttributes(headers: Headers): Attributes {
  const attributes: Attributes = {};

  headers.forEach((value, name) => {
    const header = name.toLowerCase();
    attributes[`http.request.header.${header}`] = REDACTED_HEADERS.has(header)
      ? "[REDACTED]"
      : value;
  });

  return attributes;
}

export function createHttpTelemetry(tracer: Tracer, meter: Meter): HttpTelemetry {
  const requestDuration = meter.createHistogram("http.server.request.duration", {
    description: "Duration of inbound HTTP server requests.",
    unit: "s",
    advice: { explicitBucketBoundaries: REQUEST_DURATION_BUCKETS }
  });
  const activeRequests = meter.createUpDownCounter("http.server.active_requests", {
    description: "Inbound HTTP server requests currently in flight.",
    unit: "{request}"
  });

  async function traceHttpRequest<T>(
    request: Request,
    options: HttpRequestTraceOptions<T>
  ): Promise<T> {
    const method = request.method;
    const parentContext = extractParentContext(request.headers);
    const span = tracer.startSpan(
      `${method} ${options.route}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          "http.request.method": method,
          ...options.attributes
        }
      },
      parentContext
    );
    const spanContext = trace.setSpan(parentContext, span);

    return otelContext.with(spanContext, async () => {
      const startedAt = performance.now();

      activeRequests.add(1, { "http.request.method": method });

      try {
        const result = await options.handle();
        const response = options.getResponse ? options.getResponse(result) : (result as Response);
        const size = bodySize(response);

        span.setAttribute("http.response.status_code", response.status);

        if (size !== null) span.setAttribute("http.response.body.size", size);
        if (response.status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });

        const route = options.finalize?.(span, response) ?? options.route;

        requestDuration.record((performance.now() - startedAt) / 1000, {
          ...options.metricAttributes,
          "http.request.method": method,
          "http.route": route,
          "http.response.status_code": response.status
        });

        return result;
      } catch (error) {
        recordSpanError(span, error);
        requestDuration.record((performance.now() - startedAt) / 1000, {
          ...options.metricAttributes,
          "http.request.method": method,
          "http.route": options.route
        });
        throw error;
      } finally {
        activeRequests.add(-1, { "http.request.method": method });
        span.end();
      }
    });
  }

  return { traceHttpRequest };
}
