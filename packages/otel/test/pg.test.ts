import { SpanKind, SpanStatusCode, type Tracer } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor
} from "@opentelemetry/sdk-trace-base";
import { describe, expect, it } from "vitest";

import { instrumentPgPool, type QueryablePool } from "../src/pg";

function setup() {
  const exporter = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(exporter)]
  });

  return { exporter, tracer: provider.getTracer("otel-test") as Tracer };
}

describe("instrumentPgPool", () => {
  it("instruments a pool instance", async () => {
    const { exporter, tracer } = setup();
    const pool: QueryablePool & { receiver?: unknown } = {
      query(this: unknown) {
        this && Object.assign(pool, { receiver: this });

        return Promise.resolve({ rows: [{ id: 1 }] });
      }
    };

    instrumentPgPool(pool, tracer);

    await pool.query("select * from incidents where id = $1", [42]);

    const span = exporter.getFinishedSpans()[0];

    expect(span?.name).toBe("SELECT incidents");
    expect(span?.kind).toBe(SpanKind.CLIENT);
    expect(span?.attributes["db.system"]).toBe("postgresql");
    expect(span?.attributes["db.operation.name"]).toBe("SELECT");
    expect(span?.attributes["db.collection.name"]).toBe("incidents");
    expect(span?.attributes["db.query.text"]).toBe("select * from incidents where id = $1");
  });

  it("instruments a prototype and calls the original query with the instance", async () => {
    const { exporter, tracer } = setup();

    class FakePool {
      readonly kind = "postgres";

      query(this: { kind: string }, text: string) {
        return Promise.resolve({ text, kind: this.kind });
      }
    }

    instrumentPgPool(FakePool.prototype as unknown as QueryablePool, tracer);

    const pool = new FakePool();
    const result = (await pool.query("update incidents set address = $1 where id = $2")) as {
      text: string;
      kind: string;
    };

    expect(result).toEqual({
      text: "update incidents set address = $1 where id = $2",
      kind: "postgres"
    });

    const span = exporter.getFinishedSpans()[0];

    expect(span?.name).toBe("UPDATE incidents");
    expect(span?.attributes["db.operation.name"]).toBe("UPDATE");
  });

  it("ends the query span for callback-style invocations", async () => {
    const { exporter, tracer } = setup();
    const pool: QueryablePool = {
      query(...args) {
        const callback = args.at(-1);

        if (typeof callback === "function") {
          (callback as (error: Error | null, result: unknown) => void)(null, { rowCount: 1 });
        }

        return undefined;
      }
    };

    instrumentPgPool(pool, tracer);

    await new Promise<void>((resolve) => {
      pool.query("update incidents set address = $1 where id = $2", ["x", 1], () => resolve());
    });

    const span = exporter.getFinishedSpans()[0];

    expect(span?.name).toBe("UPDATE incidents");
    expect(span?.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("only instruments a pool once", async () => {
    const { exporter, tracer } = setup();
    const pool: QueryablePool = {
      query: () => Promise.resolve({ rows: [] })
    };

    instrumentPgPool(pool, tracer);
    instrumentPgPool(pool, tracer);

    await pool.query("select 1");

    expect(exporter.getFinishedSpans()).toHaveLength(1);
  });
});
