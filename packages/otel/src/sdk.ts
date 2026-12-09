import { context, metrics, trace, type Meter, type Tracer } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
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

export type OtelOptions = {
  serviceName: string;
  serviceVersion: string;
  environment: string;
  endpoint?: string;
  spanExporter?: SpanExporter;
};

export type OtelRuntime =
  | { enabled: false; tracer: null; meter: null; shutdown: () => Promise<void> }
  | { enabled: true; tracer: Tracer; meter: Meter; shutdown: () => Promise<void> };

type GlobalProviders = {
  tracerProvider?: BasicTracerProvider;
  meterProvider?: MeterProvider;
};

let contextManagerRegistered = false;
let globalProviders: GlobalProviders | null = null;

function signalUrl(endpoint: string, signalPath: string): string {
  return `${endpoint.replace(/\/+$/, "")}${signalPath}`;
}

function releaseGlobalProviders(providers: GlobalProviders | null): void {
  if (!providers) return;

  if (providers.tracerProvider) trace.disable();
  if (providers.meterProvider) metrics.disable();
}

function registerGlobalProviders(
  tracerProvider: BasicTracerProvider,
  meterProvider: MeterProvider
): void {
  releaseGlobalProviders(globalProviders);

  const registered: GlobalProviders = {};

  if (trace.setGlobalTracerProvider(tracerProvider)) {
    registered.tracerProvider = tracerProvider;
  }

  if (metrics.setGlobalMeterProvider(meterProvider)) {
    registered.meterProvider = meterProvider;
  }

  globalProviders = registered;
}

export function initOtel(options: OtelOptions): OtelRuntime {
  const { endpoint, spanExporter } = options;

  if (!endpoint && !spanExporter) {
    return {
      enabled: false,
      tracer: null,
      meter: null,
      shutdown: () => Promise.resolve()
    };
  }

  if (!contextManagerRegistered) {
    contextManagerRegistered = true;
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  }

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: options.serviceName,
    [ATTR_SERVICE_VERSION]: options.serviceVersion,
    [ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: options.environment
  });

  const spanProcessors: SpanProcessor[] = [];

  if (endpoint) {
    spanProcessors.push(
      new BatchSpanProcessor(new OTLPTraceExporter({ url: signalUrl(endpoint, "/v1/traces") }))
    );
  }

  if (spanExporter) {
    spanProcessors.push(new SimpleSpanProcessor(spanExporter));
  }

  const tracerProvider = new BasicTracerProvider({ resource, spanProcessors });
  const meterProvider = new MeterProvider({
    resource,
    readers: endpoint
      ? [
          new PeriodicExportingMetricReader({
            exporter: new OTLPMetricExporter({ url: signalUrl(endpoint, "/v1/metrics") }),
            exportIntervalMillis: 60_000
          })
        ]
      : []
  });

  registerGlobalProviders(tracerProvider, meterProvider);

  return {
    enabled: true,
    tracer: tracerProvider.getTracer(options.serviceName, options.serviceVersion),
    meter: meterProvider.getMeter(options.serviceName, options.serviceVersion),
    async shutdown() {
      const registered = globalProviders;

      if (registered?.tracerProvider === tracerProvider) {
        trace.disable();
        registered.tracerProvider = undefined;
      }

      if (registered?.meterProvider === meterProvider) {
        metrics.disable();
        registered.meterProvider = undefined;
      }

      await Promise.allSettled([tracerProvider.shutdown(), meterProvider.shutdown()]);
    }
  };
}
