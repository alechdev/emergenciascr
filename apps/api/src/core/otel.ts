import { SpanStatusCode, type Attributes } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, BasicTracerProvider } from "@opentelemetry/sdk-trace-base";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

import type { Middleware } from "./http";

export type OtelRuntime = {
  middleware: Middleware;
  shutdown: () => Promise<void>;
};

function signalUrl(endpoint: string, signalPath: string): string {
  return `${endpoint.replace(/\/+$/, "")}${signalPath}`;
}

export function createOtel(options: { serviceName: string; endpoint?: string }): OtelRuntime {
  if (!options.endpoint) {
    return {
      middleware: (_context, next) => next(),
      shutdown: () => Promise.resolve()
    };
  }

  const resource = resourceFromAttributes({ [ATTR_SERVICE_NAME]: options.serviceName });

  const tracerProvider = new BasicTracerProvider({
    resource,
    spanProcessors: [
      new BatchSpanProcessor(
        new OTLPTraceExporter({ url: signalUrl(options.endpoint, "/v1/traces") })
      )
    ]
  });

  const meterProvider = new MeterProvider({
    resource,
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({ url: signalUrl(options.endpoint, "/v1/metrics") }),
        exportIntervalMillis: 60_000
      })
    ]
  });

  const tracer = tracerProvider.getTracer(options.serviceName);
  const requestDuration = meterProvider
    .getMeter(options.serviceName)
    .createHistogram("http.server.request.duration", {
      description: "Duration of inbound HTTP server requests.",
      unit: "s"
    });

  return {
    async middleware(context, next) {
      const startedAt = performance.now();
      const span = tracer.startSpan(`${context.request.method} ${context.url.pathname}`, {
        attributes: {
          "http.request.method": context.request.method,
          "url.path": context.url.pathname
        }
      });

      try {
        const response = await next();
        const attributes: Attributes = {
          "http.request.method": context.request.method,
          "http.response.status_code": response.status,
          "http.route": context.route?.path ?? context.url.pathname
        };

        span.setAttribute("http.response.status_code", response.status);
        span.setAttribute("http.route", attributes["http.route"] as string);

        if (response.status >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR });
        }

        requestDuration.record((performance.now() - startedAt) / 1000, attributes);

        return response;
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.message : String(error)
        });
        span.recordException(error instanceof Error ? error : String(error));
        requestDuration.record((performance.now() - startedAt) / 1000, {
          "http.request.method": context.request.method,
          "http.route": context.route?.path ?? context.url.pathname
        });
        throw error;
      } finally {
        span.end();
      }
    },
    async shutdown() {
      await Promise.allSettled([tracerProvider.shutdown(), meterProvider.shutdown()]);
    }
  };
}
