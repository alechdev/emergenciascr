import env from "@api/env";
import { createRouter } from "@api/lib/create-app";
import { adminAuth } from "@api/middlewares/admin-auth";
import { db } from "@bomberoscr/db/index";
import { and, desc, eq, inArray, sql } from "@bomberoscr/db/operators";
import { backfillDays, backfillItems, backfillRuns } from "@bomberoscr/db/schema";
import { createBackfillRun } from "@bomberoscr/sync-domain/backfill";
import { deleteCookie, setCookie } from "hono/cookie";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const backfillAdminRouter = createRouter();
const loginBody = z.object({ token: z.string().min(1).max(4096) });
const rangeBody = z.object({ from: z.string().length(10), to: z.string().length(10) });
const actionBody = z.object({ action: z.enum(["pause", "resume", "cancel", "retry"]) });

// A same-site cookie plus this check protects every state-changing request from CSRF.
backfillAdminRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    try {
      if (!origin || new URL(origin).host !== c.req.header("host"))
        return c.json({ message: "Invalid origin" }, 403);
    } catch {
      return c.json({ message: "Invalid origin" }, 403);
    }
  }
  await next();
});

backfillAdminRouter.post("/session", async (c) => {
  if (!env.ADMIN_TOKEN) return c.json({ message: "Admin authentication is disabled" }, 503);
  const body = loginBody.safeParse(await c.req.json().catch(() => null));
  const supplied = Buffer.from(body.success ? body.data.token : "");
  const expected = Buffer.from(env.ADMIN_TOKEN);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return c.json({ message: "Unauthorized" }, 401);
  }
  setCookie(c, "admin-token", env.ADMIN_TOKEN, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "Strict",
    path: "/api/admin",
    maxAge: 8 * 60 * 60
  });
  return c.json({ success: true });
});

backfillAdminRouter.delete("/session", (c) => {
  deleteCookie(c, "admin-token", { path: "/api/admin" });
  return c.json({ success: true });
});

backfillAdminRouter.use("/backfills/*", adminAuth);
backfillAdminRouter.use("/backfills", adminAuth);

backfillAdminRouter.get("/backfills", async (c) => {
  const runs = await db.select().from(backfillRuns).orderBy(desc(backfillRuns.id)).limit(100);
  const ids = runs.map((run) => run.id);
  if (!ids.length) return c.json({ runs: [] });
  const [days, items] = await Promise.all([
    db
      .select({
        runId: backfillDays.runId,
        status: backfillDays.status,
        count: sql<number>`count(*)::int`
      })
      .from(backfillDays)
      .where(inArray(backfillDays.runId, ids))
      .groupBy(backfillDays.runId, backfillDays.status),
    db
      .select({
        runId: backfillItems.runId,
        status: backfillItems.status,
        count: sql<number>`count(*)::int`
      })
      .from(backfillItems)
      .where(inArray(backfillItems.runId, ids))
      .groupBy(backfillItems.runId, backfillItems.status)
  ]);
  return c.json({
    runs: runs.map((run) => ({
      ...run,
      days: Object.fromEntries(
        days.filter((entry) => entry.runId === run.id).map((entry) => [entry.status, entry.count])
      ),
      items: Object.fromEntries(
        items.filter((entry) => entry.runId === run.id).map((entry) => [entry.status, entry.count])
      )
    }))
  });
});

backfillAdminRouter.post("/backfills", async (c) => {
  const body = rangeBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ message: "Invalid date range" }, 400);
  try {
    const run = await createBackfillRun(db, body.data.from, body.data.to);
    return c.json({ run }, 201);
  } catch (error) {
    if (error instanceof RangeError) return c.json({ message: error.message }, 400);
    throw error;
  }
});

backfillAdminRouter.get("/backfills/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647)
    return c.json({ message: "Invalid run ID" }, 400);
  const [run] = await db.select().from(backfillRuns).where(eq(backfillRuns.id, id));
  if (!run) return c.json({ message: "Not found" }, 404);
  const days = await db
    .select()
    .from(backfillDays)
    .where(eq(backfillDays.runId, id))
    .orderBy(backfillDays.day);
  const errors = await db
    .select({
      incidentId: backfillItems.incidentId,
      status: backfillItems.status,
      lastError: backfillItems.lastError
    })
    .from(backfillItems)
    .where(and(eq(backfillItems.runId, id), inArray(backfillItems.status, ["failed", "partial"])))
    .limit(100);
  return c.json({ run, days, errors });
});

backfillAdminRouter.post("/backfills/:id/actions", async (c) => {
  const id = Number(c.req.param("id"));
  const body = actionBody.safeParse(await c.req.json().catch(() => null));
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647 || !body.success)
    return c.json({ message: "Invalid request" }, 400);
  const result = await db.transaction(async (tx) => {
    const [run] = await tx.select().from(backfillRuns).where(eq(backfillRuns.id, id)).for("update");
    if (!run) return "missing" as const;
    const action = body.data.action;
    if (action === "pause" && (run.status === "running" || run.status === "pending")) {
      await tx.update(backfillRuns).set({ status: "paused" }).where(eq(backfillRuns.id, id));
    } else if (action === "resume" && run.status === "paused") {
      await tx.update(backfillRuns).set({ status: "running" }).where(eq(backfillRuns.id, id));
    } else if (action === "cancel" && ["pending", "running", "paused"].includes(run.status)) {
      await tx
        .update(backfillRuns)
        .set({ status: "cancelled", finishedAt: new Date() })
        .where(eq(backfillRuns.id, id));
    } else if (action === "retry" && run.status === "failed") {
      await tx
        .update(backfillDays)
        .set({ status: "pending", lastError: null })
        .where(and(eq(backfillDays.runId, id), eq(backfillDays.status, "failed")));
      await tx
        .update(backfillItems)
        .set({ status: "pending", lastError: null, completedAt: null })
        .where(
          and(eq(backfillItems.runId, id), inArray(backfillItems.status, ["failed", "partial"]))
        );
      await tx
        .update(backfillRuns)
        .set({ status: "running", finishedAt: null })
        .where(eq(backfillRuns.id, id));
    } else return "invalid" as const;
    return "ok" as const;
  });
  if (result === "missing") return c.json({ message: "Not found" }, 404);
  if (result === "invalid") return c.json({ message: "Action unavailable" }, 409);
  return c.json({ success: true });
});
