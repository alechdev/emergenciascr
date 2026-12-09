import { instrumentPgPool, type QueryablePool } from "./core/otel";
import { env } from "./env";

import type { Database } from "@emergenciascr/db/index";

// Loaded after env: @emergenciascr/db validates DRIZZLE_POSTGRES_URL at import time.
const { app } = await import("./app");
const { db, closeDb } = await import("@emergenciascr/db/index");

if (app.telemetry.tracer) {
  const pool = (db as Database & { $client: QueryablePool }).$client;
  instrumentPgPool(pool, app.telemetry.tracer);
}

const SHUTDOWN_TIMEOUT_MS = 30_000;

const server = app.listen({ port: env.PORT });

console.log(
  JSON.stringify({
    level: "info",
    message: "Emergencias CR API listening",
    service: env.OTEL_SERVICE_NAME,
    port: server.port,
    url: server.url.toString()
  })
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  const timeout = setTimeout(() => {
    console.error(JSON.stringify({ level: "error", message: "Forced shutdown", signal }));
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    await server.stop();
    await app.close();
    await closeDb();
    clearTimeout(timeout);
    console.log(JSON.stringify({ level: "info", message: "Shutdown complete", signal }));
    process.exit(0);
  } catch (error) {
    clearTimeout(timeout);
    console.error(
      JSON.stringify({
        level: "error",
        message: "Shutdown failed",
        signal,
        error: error instanceof Error ? error.message : String(error)
      })
    );
    process.exit(1);
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
