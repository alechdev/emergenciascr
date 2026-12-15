import { desc, eq } from "@emergenciascr/db/operators";
import {
  type GeocodingRunStatus,
  cantons,
  districts,
  incidentGeocodingRuns,
  incidents,
  provinces,
  stations
} from "@emergenciascr/db/schema";
import { lockIncident } from "@emergenciascr/sync-domain/persist";
import { isEstimatedCoordinatesSource } from "@emergenciascr/sync-domain/types";
import { SpanStatusCode, type Tracer, trace } from "@opentelemetry/api";

import { type RunGeocodingAgentParams, runGeocodingAgent } from "@/geocoding/agent";
import {
  DEFAULT_MAX_STATION_DISTANCE_METERS,
  hashGeocodingInput,
  validateResolvedCoordinates
} from "@/geocoding/geo";
import logger from "@/lib/logger";
import {
  geocodeDecisionChecks,
  geocodeResults,
  geocodeTokens,
  geocodeToolCalls
} from "@/lib/metrics";

import type { RegeocodeDecisionInput, RegeocodeDecisionResult } from "@/geocoding/decision";
import type { DailyQuotaLimiter } from "@/geocoding/quota";
import type { FetchLike } from "@/geocoding/tools";
import type { GeocodingAgentResult, GeocodingInput } from "@/geocoding/types";
import type { Database } from "@emergenciascr/db/client";
import type { SyncIncidentOutcome } from "@emergenciascr/sync-domain/pipeline";
import type { LanguageModel } from "ai";
import type winston from "winston";

export interface GeocodeDeps {
  db: Database;
  model: LanguageModel;
  modelName: string;
  photonBaseUrl: string;
  googleMapsApiKey?: string;
  googleQuota?: DailyQuotaLimiter;
  maxStationDistanceMeters?: number;
  now?: () => Date;
  fetchFn?: FetchLike;
  runAgent?: (params: RunGeocodingAgentParams) => Promise<GeocodingAgentResult>;
  decisionGate?: (input: RegeocodeDecisionInput) => Promise<RegeocodeDecisionResult>;
  tracer?: Tracer;
  log?: winston.Logger;
}

export interface GeocodeIncidentOutcome {
  incidentId: number;
  status: GeocodingRunStatus;
  reason?: string;
  source?: string | null;
  precision?: string | null;
  latitude?: number;
  longitude?: number;
}

/**
 * Whether a stored incident already has authoritative SIGAE coordinates (which must never
 * be overwritten by geocoded estimates).
 */
export function hasRealSigaeCoordinates(row: {
  latitude: string;
  longitude: string;
  coordinatesSource: "sigae" | "photon" | "google" | null;
}): boolean {
  if (row.coordinatesSource === "sigae") return true;
  if (isEstimatedCoordinatesSource(row.coordinatesSource)) return false;
  const lat = Number(row.latitude);
  const lon = Number(row.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0;
}

/**
 * Decides from a poll's outcome whether to enqueue a background geocoding job, without extra
 * DB reads on the poll hot path.
 */
export function shouldScheduleGeocoding(outcome: SyncIncidentOutcome): boolean {
  if (outcome.deleted) return false;
  if (outcome.kind !== "ok" && outcome.kind !== "partial") return false;
  if (outcome.changes.length === 0) return false;

  for (const change of outcome.changes) {
    if (change.entity !== "incident") continue;

    if (change.kind === "added" && change.field === "*") {
      const row = change.newValue;
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const address = typeof row.address === "string" ? row.address.trim() : "";
      if (!address) return false;
      const lat = Number(row.latitude);
      const lon = Number(row.longitude);
      const source =
        row.coordinatesSource === "sigae" ||
        row.coordinatesSource === "photon" ||
        row.coordinatesSource === "google"
          ? row.coordinatesSource
          : null;
      const hasRealCoords =
        source === "sigae" ||
        (!isEstimatedCoordinatesSource(source) &&
          Number.isFinite(lat) &&
          Number.isFinite(lon) &&
          lat !== 0 &&
          lon !== 0);
      return !hasRealCoords;
    }

    if (
      (change.field === "address" || change.field === "importantDetails") &&
      (change.kind === "set" || change.kind === "changed")
    ) {
      return true;
    }
  }
  return false;
}

export async function geocodeIncident(
  deps: GeocodeDeps,
  job: { incidentId: number; jobId?: string }
): Promise<GeocodeIncidentOutcome> {
  const tracer = deps.tracer ?? trace.getTracer("sync-v2");
  const log = deps.log ?? logger;
  const now = deps.now ?? (() => new Date());
  const executeAgent = deps.runAgent ?? runGeocodingAgent;
  const maxDistance = deps.maxStationDistanceMeters ?? DEFAULT_MAX_STATION_DISTANCE_METERS;
  const { incidentId } = job;

  return tracer.startActiveSpan(
    "sync.geocode",
    { attributes: { "sync.incident_id": incidentId } },
    async (span): Promise<GeocodeIncidentOutcome> => {
      const startedAt = performance.now();
      try {
        const [row] = await deps.db
          .select({
            id: incidents.id,
            address: incidents.address,
            importantDetails: incidents.importantDetails,
            latitude: incidents.latitude,
            longitude: incidents.longitude,
            coordinatesSource: incidents.coordinatesSource,
            provinceName: provinces.name,
            cantonName: cantons.name,
            districtName: districts.name,
            stationName: stations.name,
            stationLatitude: stations.latitude,
            stationLongitude: stations.longitude
          })
          .from(incidents)
          .leftJoin(provinces, eq(incidents.provinceId, provinces.id))
          .leftJoin(cantons, eq(incidents.cantonId, cantons.id))
          .leftJoin(districts, eq(incidents.districtId, districts.id))
          .leftJoin(stations, eq(incidents.responsibleStation, stations.id))
          .where(eq(incidents.id, incidentId));

        if (!row) {
          span.setAttribute("sync.geocode.status", "skipped");
          return { incidentId, status: "skipped", reason: "incident_not_found" };
        }

        if (hasRealSigaeCoordinates(row)) {
          span.setAttribute("sync.geocode.status", "skipped");
          return { incidentId, status: "skipped", reason: "has_sigae_coordinates" };
        }

        const trimmedAddress = row.address.trim();
        if (!trimmedAddress) {
          span.setAttribute("sync.geocode.status", "skipped");
          return { incidentId, status: "skipped", reason: "empty_address" };
        }

        const stationLat = Number(row.stationLatitude);
        const stationLon = Number(row.stationLongitude);
        if (
          !Number.isFinite(stationLat) ||
          !Number.isFinite(stationLon) ||
          stationLat === 0 ||
          stationLon === 0
        ) {
          span.setAttribute("sync.geocode.status", "skipped");
          return { incidentId, status: "skipped", reason: "missing_station_coordinates" };
        }

        const input: GeocodingInput = {
          incidentId,
          address: trimmedAddress,
          importantDetails: row.importantDetails.trim(),
          province: row.provinceName,
          canton: row.cantonName,
          district: row.districtName,
          stationName: row.stationName,
          stationLatitude: stationLat,
          stationLongitude: stationLon
        };
        const addressHash = hashGeocodingInput(input);

        // Idempotency: skip if we already completed a non-failed run for this exact input.
        const [previousRun] = await deps.db
          .select({
            id: incidentGeocodingRuns.id,
            status: incidentGeocodingRuns.status,
            addressHash: incidentGeocodingRuns.addressHash,
            input: incidentGeocodingRuns.input,
            matchedLabel: incidentGeocodingRuns.matchedLabel,
            precision: incidentGeocodingRuns.precision
          })
          .from(incidentGeocodingRuns)
          .where(eq(incidentGeocodingRuns.incidentId, incidentId))
          .orderBy(desc(incidentGeocodingRuns.createdAt))
          .limit(1);

        if (
          previousRun &&
          previousRun.addressHash === addressHash &&
          previousRun.status !== "failed"
        ) {
          span.setAttribute("sync.geocode.status", "skipped");
          return { incidentId, status: "skipped", reason: "already_geocoded" };
        }

        // On re-runs (a prior non-failed run exists with a different address/details hash),
        // ask the decision model whether the update actually adds new location info.
        if (previousRun && previousRun.status !== "failed" && deps.decisionGate) {
          const prevInput = extractPreviousText(previousRun.input);
          try {
            const decision = await deps.decisionGate({
              previousAddress: prevInput.address,
              previousImportantDetails: prevInput.importantDetails,
              previousMatchedLabel: previousRun.matchedLabel,
              previousPrecision: previousRun.precision,
              previousStatus: previousRun.status,
              nextInput: input
            });
            geocodeDecisionChecks.add(1, {
              outcome: decision.shouldRegeocode ? "rerun" : "skip"
            });
            if (decision.promptTokens && decision.promptTokens > 0) {
              geocodeTokens.add(decision.promptTokens, { type: "uncached_input" });
            }
            if (!decision.shouldRegeocode) {
              const reason = `decision_model_skipped (p=${decision.probability.toFixed(3)})`;
              geocodeResults.add(1, { status: "skipped", source: "none", precision: "none" });
              await deps.db.insert(incidentGeocodingRuns).values({
                incidentId,
                status: "skipped",
                model: decision.model,
                addressHash,
                input,
                rejectionReason: reason,
                steps: [],
                stepCount: 0,
                photonCalls: 0,
                googleCalls: 0,
                offsetCalls: 0,
                inputTokens: decision.promptTokens,
                totalTokens: decision.promptTokens,
                durationMs: decision.durationMs,
                createdAt: now()
              });
              span.setAttributes({
                "sync.geocode.status": "skipped",
                "sync.geocode.decision_probability": decision.probability
              });
              log.info("re-geocoding skipped by decision model", {
                incidentId,
                jobId: job.jobId,
                model: decision.model,
                probability: decision.probability,
                durationMs: decision.durationMs
              });
              return { incidentId, status: "skipped", reason };
            }
          } catch (error) {
            geocodeDecisionChecks.add(1, { outcome: "error" });
            log.warn("re-geocoding decision check failed, proceeding with geocoder", {
              incidentId,
              jobId: job.jobId,
              error
            });
          }
        }

        let agentResult: GeocodingAgentResult;
        try {
          agentResult = await executeAgent({
            model: deps.model,
            input,
            toolsConfig: {
              photonBaseUrl: deps.photonBaseUrl,
              googleMapsApiKey: deps.googleMapsApiKey,
              googleQuota: deps.googleQuota,
              fetchFn: deps.fetchFn
            }
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          geocodeResults.add(1, { status: "failed", source: "none", precision: "none" });
          await deps.db.insert(incidentGeocodingRuns).values({
            incidentId,
            status: "failed",
            model: deps.modelName,
            addressHash,
            input,
            error: message,
            steps: [],
            stepCount: 0,
            photonCalls: 0,
            googleCalls: 0,
            offsetCalls: 0,
            durationMs: Math.round(performance.now() - startedAt),
            createdAt: now()
          });
          throw error;
        }

        const { output } = agentResult;
        recordAgentTelemetryMetrics(agentResult);
        const baseRunRow = {
          incidentId,
          model: deps.modelName,
          addressHash,
          input,
          latitude: String(output.latitude),
          longitude: String(output.longitude),
          source: output.source,
          precision: output.precision,
          matchedLabel: output.matchedLabel,
          reasoning: output.reasoning,
          steps: agentResult.steps,
          stepCount: agentResult.stepCount,
          photonCalls: agentResult.photonCalls,
          googleCalls: agentResult.googleCalls,
          offsetCalls: agentResult.offsetCalls,
          inputTokens: agentResult.usage.inputTokens,
          outputTokens: agentResult.usage.outputTokens,
          totalTokens: agentResult.usage.totalTokens,
          durationMs: agentResult.durationMs,
          createdAt: now()
        };

        const resolvedSource = output.source;
        const resolvedPrecision = output.precision;
        if (resolvedSource === "station" || resolvedPrecision === "station") {
          geocodeResults.add(1, {
            status: "fallback",
            source: output.source,
            precision: output.precision
          });
          await deps.db.insert(incidentGeocodingRuns).values({
            ...baseRunRow,
            status: "fallback"
          });
          span.setAttributes({
            "sync.geocode.status": "fallback",
            "sync.geocode.source": output.source,
            "sync.geocode.steps": agentResult.stepCount
          });
          log.info("geocoding fell back to station", {
            incidentId,
            jobId: job.jobId,
            steps: agentResult.stepCount,
            photonCalls: agentResult.photonCalls,
            googleCalls: agentResult.googleCalls,
            durationMs: agentResult.durationMs
          });
          return {
            incidentId,
            status: "fallback",
            source: output.source,
            precision: output.precision
          };
        }

        const validation = validateResolvedCoordinates(output, stationLat, stationLon, maxDistance);
        if (!validation.valid) {
          geocodeResults.add(1, {
            status: "rejected",
            source: output.source,
            precision: output.precision
          });
          await deps.db.insert(incidentGeocodingRuns).values({
            ...baseRunRow,
            status: "rejected",
            rejectionReason: validation.reason
          });
          span.setAttributes({
            "sync.geocode.status": "rejected",
            "sync.geocode.source": output.source,
            "sync.geocode.steps": agentResult.stepCount
          });
          log.warn("geocoding result rejected by guardrails", {
            incidentId,
            jobId: job.jobId,
            reason: validation.reason,
            source: output.source,
            precision: output.precision,
            latitude: output.latitude,
            longitude: output.longitude,
            durationMs: agentResult.durationMs
          });
          return {
            incidentId,
            status: "rejected",
            reason: validation.reason,
            source: output.source,
            precision: output.precision
          };
        }

        // Write under the per-incident advisory lock so we never race with a SIGAE poll
        // that just delivered authoritative coordinates.
        const writeStatus = await deps.db.transaction(async (tx) => {
          await lockIncident(tx, incidentId);
          const [latest] = await tx
            .select({
              latitude: incidents.latitude,
              longitude: incidents.longitude,
              coordinatesSource: incidents.coordinatesSource
            })
            .from(incidents)
            .where(eq(incidents.id, incidentId));

          if (!latest) {
            await tx.insert(incidentGeocodingRuns).values({
              ...baseRunRow,
              status: "skipped",
              rejectionReason: "incident_deleted"
            });
            return { status: "skipped" as const, reason: "incident_deleted" };
          }

          if (hasRealSigaeCoordinates(latest)) {
            await tx.insert(incidentGeocodingRuns).values({
              ...baseRunRow,
              status: "skipped",
              rejectionReason: "sigae_coordinates_arrived"
            });
            return { status: "skipped" as const, reason: "sigae_coordinates_arrived" };
          }

          await tx
            .update(incidents)
            .set({
              latitude: String(output.latitude),
              longitude: String(output.longitude),
              coordinatesSource: resolvedSource,
              coordinatesPrecision: resolvedPrecision,
              modifiedAt: now()
            })
            .where(eq(incidents.id, incidentId));

          await tx.insert(incidentGeocodingRuns).values({
            ...baseRunRow,
            status: "applied"
          });

          return { status: "applied" as const };
        });

        geocodeResults.add(1, {
          status: writeStatus.status,
          source: output.source,
          precision: output.precision
        });

        span.setAttributes({
          "sync.geocode.status": writeStatus.status,
          "sync.geocode.source": output.source,
          "sync.geocode.precision": output.precision,
          "sync.geocode.steps": agentResult.stepCount
        });

        log.info("geocoding completed", {
          incidentId,
          jobId: job.jobId,
          status: writeStatus.status,
          reason: "reason" in writeStatus ? writeStatus.reason : undefined,
          source: output.source,
          precision: output.precision,
          matchedLabel: output.matchedLabel,
          distanceFromStationMeters: validation.distanceFromStationMeters,
          steps: agentResult.stepCount,
          photonCalls: agentResult.photonCalls,
          googleCalls: agentResult.googleCalls,
          offsetCalls: agentResult.offsetCalls,
          durationMs: agentResult.durationMs
        });

        return {
          incidentId,
          status: writeStatus.status,
          reason: "reason" in writeStatus ? writeStatus.reason : undefined,
          source: output.source,
          precision: output.precision,
          latitude: output.latitude,
          longitude: output.longitude
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        span.recordException({ name: error instanceof Error ? error.name : "Error", message });
        span.setStatus({ code: SpanStatusCode.ERROR, message });
        throw error;
      } finally {
        span.end();
      }
    }
  );
}

function extractPreviousText(raw: unknown): { address: string; importantDetails: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { address: "", importantDetails: "" };
  }
  const obj = raw as Record<string, unknown>;
  return {
    address: typeof obj.address === "string" ? obj.address : "",
    importantDetails: typeof obj.importantDetails === "string" ? obj.importantDetails : ""
  };
}

function recordAgentTelemetryMetrics(result: GeocodingAgentResult): void {
  if (result.photonCalls > 0) geocodeToolCalls.add(result.photonCalls, { tool: "photon" });
  if (result.googleCalls > 0) geocodeToolCalls.add(result.googleCalls, { tool: "google" });
  if (result.offsetCalls > 0) geocodeToolCalls.add(result.offsetCalls, { tool: "offset" });

  const totalInput = result.usage.inputTokens ?? 0;
  const cachedInput = Math.min(result.usage.cachedInputTokens ?? 0, totalInput);
  const uncachedInput = Math.max(0, totalInput - cachedInput);
  const output = result.usage.outputTokens ?? 0;

  if (uncachedInput > 0) geocodeTokens.add(uncachedInput, { type: "uncached_input" });
  if (cachedInput > 0) geocodeTokens.add(cachedInput, { type: "cached_input" });
  if (output > 0) geocodeTokens.add(output, { type: "output" });
}
