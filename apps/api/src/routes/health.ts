import { db, sql } from "@emergenciascr/db/index";

import { defineRoute } from "../core/route";
import { healthResponse } from "../schemas/health";

export const healthRoute = defineRoute({
  method: "GET",
  path: "/api/health",
  operationId: "getHealthcheck",
  summary: "Health check",
  description: "Check whether the API is up, responsive and able to reach the database.",
  tags: ["Health"],
  responses: {
    200: {
      description: "API is healthy",
      schema: healthResponse
    },
    503: {
      description: "API is up but the database is unavailable",
      schema: healthResponse
    }
  },
  cacheControl: "no-store",
  async handler(context) {
    const timestamp = new Date().toISOString();

    try {
      await db.execute(sql`select 1`);
      return context.json({ status: "ok", timestamp });
    } catch {
      return context.json(
        { status: "error", timestamp, message: "Database unavailable" },
        { status: 503 }
      );
    }
  }
});
