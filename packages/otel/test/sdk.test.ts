import { metrics, trace } from "@opentelemetry/api";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { afterEach, describe, expect, it } from "vitest";

import { initOtel, type OtelRuntime } from "../src/sdk";

const runtimes: OtelRuntime[] = [];

afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.shutdown()));
});

describe("initOtel", () => {
  it("is a no-op without an endpoint or span exporter", async () => {
    const otel = initOtel({
      serviceName: "otel-test",
      serviceVersion: "1.2.3",
      environment: "test"
    });

    expect(otel.enabled).toBe(false);
    expect(otel.tracer).toBeNull();
    expect(otel.meter).toBeNull();
    await expect(otel.shutdown()).resolves.toBeUndefined();
  });

  it("registers providers with the service resource", async () => {
    const exporter = new InMemorySpanExporter();
    const otel = initOtel({
      serviceName: "otel-test",
      serviceVersion: "1.2.3",
      environment: "test",
      spanExporter: exporter
    });

    runtimes.push(otel);

    expect(otel.enabled).toBe(true);

    if (!otel.enabled) throw new Error("Tracing is disabled");

    otel.tracer.startSpan("example").end();

    const span = exporter.getFinishedSpans()[0];

    expect(span?.name).toBe("example");
    expect(span?.resource.attributes["service.name"]).toBe("otel-test");
    expect(span?.resource.attributes["service.version"]).toBe("1.2.3");
    expect(span?.resource.attributes["deployment.environment.name"]).toBe("test");
  });

  it("registers the active tracer and meter globally", async () => {
    const exporter = new InMemorySpanExporter();
    const otel = initOtel({
      serviceName: "otel-test",
      serviceVersion: "1.2.3",
      environment: "test",
      spanExporter: exporter
    });

    runtimes.push(otel);

    expect(metrics.getMeterProvider()).toBeInstanceOf(MeterProvider);

    trace.getTracer("probe").startSpan("global").end();

    expect(exporter.getFinishedSpans().map((span) => span.name)).toContain("global");
  });
});
