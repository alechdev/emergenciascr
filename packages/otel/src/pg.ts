import { SpanKind, type Attributes, type Tracer } from "@opentelemetry/api";

import { recordSpanError } from "./span";

export type QueryablePool = {
  query(...args: unknown[]): unknown;
};

const QUERY_TEXT_LIMIT = 500;
const INSTRUMENTED_POOL = Symbol.for("@emergenciascr/otel.pg-pool-instrumented");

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

  const originalQuery = pool.query;

  target.query = function instrumentedQuery(this: unknown, ...args: unknown[]): unknown {
    const text = queryTextOf(args);

    if (text === null) {
      return originalQuery.apply(this, args);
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
    const end = (error?: unknown): void => {
      if (error !== undefined && error !== null) recordSpanError(span, error);

      span.end();
    };
    const callback = args.at(-1);

    if (typeof callback === "function") {
      args[args.length - 1] = (...callbackArgs: unknown[]) => {
        end(callbackArgs[0]);
        return (callback as (...values: unknown[]) => unknown)(...callbackArgs);
      };

      try {
        return originalQuery.apply(this, args);
      } catch (error) {
        end(error);
        throw error;
      }
    }

    let result: unknown;

    try {
      result = originalQuery.apply(this, args);
    } catch (error) {
      end(error);
      throw error;
    }

    if (isPromiseLike(result)) {
      return result.then(
        (value) => {
          end();
          return value;
        },
        (error: unknown) => {
          end(error);
          throw error;
        }
      );
    }

    end();

    return result;
  };

  return pool;
}
