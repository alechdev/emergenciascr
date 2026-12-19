import type { Database } from "@emergenciascr/db/client";

/**
 * Runtime dependencies passed to every tool factory. Tools read shared helpers from
 * `lib/` in the same app runtime; the queue-spawned agent receives its database
 * explicitly so tests and evals can point it at a snapshot (e.g. 127.0.0.1:25433).
 */
export interface IncidentToolContext {
  database: Database;
}
