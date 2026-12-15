import "dotenv/config";
import { closeDb, db } from "@emergenciascr/db/index";
import { and, desc, eq, isNull, ne, or } from "@emergenciascr/db/operators";
import { cantons, districts, incidents, provinces, stations } from "@emergenciascr/db/schema";

import { createOpenAIModel, runGeocodingAgent } from "@/geocoding/agent";
import {
  DEFAULT_MAX_STATION_DISTANCE_METERS,
  haversineDistanceMeters,
  validateResolvedCoordinates
} from "@/geocoding/geo";
import { createMemoryDailyQuotaLimiter } from "@/geocoding/quota";

import type { GeocodingInput } from "@/geocoding/types";

interface CliOptions {
  limit: number;
  concurrency: number;
  allowGoogle: boolean;
  verbose: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let limit = 20;
  let concurrency = 3;
  let allowGoogle = true;
  let verbose = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--limit" && argv[i + 1]) {
      limit = Math.max(1, Number.parseInt(argv[i + 1] ?? "20", 10));
      i += 1;
    } else if (arg === "--concurrency" && argv[i + 1]) {
      concurrency = Math.max(1, Number.parseInt(argv[i + 1] ?? "3", 10));
      i += 1;
    } else if (arg === "--no-google") {
      allowGoogle = false;
    } else if (arg === "--verbose" || arg === "-v") {
      verbose = true;
    }
  }
  return { limit, concurrency, allowGoogle, verbose };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] ?? 0;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

interface EvalRow {
  incidentId: number;
  stationErrorMeters: number;
  agentErrorMeters: number;
  source: string;
  precision: string;
  status: "applied" | "fallback" | "rejected" | "failed";
  photonCalls: number;
  googleCalls: number;
  offsetCalls: number;
  steps: number;
  durationMs: number;
  totalTokens: number;
  matchedLabel?: string;
  note?: string;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const baseURL = process.env.OPENAI_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY;
  const modelName = process.env.OPENAI_MODEL || "deepseek-v4.1-flash-1214";
  const photonBaseUrl = process.env.PHOTON_BASE_URL || "https://photon.emergenciascr.com";
  const googleMapsApiKey = options.allowGoogle ? process.env.GOOGLE_MAPS_API_KEY : undefined;
  const googleDailyLimit = Number.parseInt(process.env.GOOGLE_MAPS_DAILY_LIMIT || "250", 10);

  if (!baseURL || !apiKey) {
    throw new Error("OPENAI_BASE_URL and OPENAI_API_KEY must be set to run eval:geocoding.");
  }

  const rows = await db
    .select({
      id: incidents.id,
      address: incidents.address,
      importantDetails: incidents.importantDetails,
      latitude: incidents.latitude,
      longitude: incidents.longitude,
      provinceName: provinces.name,
      cantonName: cantons.name,
      districtName: districts.name,
      stationName: stations.name,
      stationLatitude: stations.latitude,
      stationLongitude: stations.longitude
    })
    .from(incidents)
    .innerJoin(stations, eq(incidents.responsibleStation, stations.id))
    .leftJoin(provinces, eq(incidents.provinceId, provinces.id))
    .leftJoin(cantons, eq(incidents.cantonId, cantons.id))
    .leftJoin(districts, eq(incidents.districtId, districts.id))
    .where(
      and(
        ne(incidents.latitude, "0"),
        ne(incidents.longitude, "0"),
        ne(incidents.address, ""),
        or(isNull(incidents.coordinatesSource), eq(incidents.coordinatesSource, "sigae"))
      )
    )
    .orderBy(desc(incidents.incidentTimestamp))
    .limit(options.limit);

  console.log(
    `Evaluating ${rows.length} verified SIGAE incidents with model=${modelName} photon=${photonBaseUrl} google=${Boolean(googleMapsApiKey)}`
  );

  const model = createOpenAIModel({ baseURL, apiKey, model: modelName });
  const googleQuota = createMemoryDailyQuotaLimiter(googleDailyLimit);
  const results: EvalRow[] = [];

  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < rows.length) {
      const idx = cursor;
      cursor += 1;
      const row = rows[idx];
      if (!row) break;

      const trueLat = Number(row.latitude);
      const trueLon = Number(row.longitude);
      const stationLat = Number(row.stationLatitude);
      const stationLon = Number(row.stationLongitude);

      if (
        !Number.isFinite(trueLat) ||
        !Number.isFinite(trueLon) ||
        !Number.isFinite(stationLat) ||
        !Number.isFinite(stationLon) ||
        stationLat === 0 ||
        stationLon === 0
      ) {
        continue;
      }

      const stationErrorMeters = Math.round(
        haversineDistanceMeters(trueLat, trueLon, stationLat, stationLon)
      );

      const input: GeocodingInput = {
        incidentId: row.id,
        address: row.address.trim(),
        importantDetails: row.importantDetails.trim(),
        province: row.provinceName,
        canton: row.cantonName,
        district: row.districtName,
        stationName: row.stationName,
        stationLatitude: stationLat,
        stationLongitude: stationLon
      };

      try {
        const agent = await runGeocodingAgent({
          model,
          input,
          toolsConfig: {
            photonBaseUrl,
            googleMapsApiKey,
            googleQuota
          }
        });
        const { output } = agent;
        let status: EvalRow["status"] = "applied";
        let resolvedLat = output.latitude;
        let resolvedLon = output.longitude;
        let note: string | undefined;

        if (output.source === "station" || output.precision === "station") {
          status = "fallback";
          resolvedLat = stationLat;
          resolvedLon = stationLon;
        } else {
          const check = validateResolvedCoordinates(
            output,
            stationLat,
            stationLon,
            DEFAULT_MAX_STATION_DISTANCE_METERS
          );
          if (!check.valid) {
            status = "rejected";
            resolvedLat = stationLat;
            resolvedLon = stationLon;
            note = check.reason;
          }
        }

        const agentErrorMeters = Math.round(
          haversineDistanceMeters(trueLat, trueLon, resolvedLat, resolvedLon)
        );
        const evalRow: EvalRow = {
          incidentId: row.id,
          stationErrorMeters,
          agentErrorMeters,
          source: output.source,
          precision: output.precision,
          status,
          photonCalls: agent.photonCalls,
          googleCalls: agent.googleCalls,
          offsetCalls: agent.offsetCalls,
          steps: agent.stepCount,
          durationMs: agent.durationMs,
          totalTokens: agent.usage.totalTokens ?? 0,
          matchedLabel: output.matchedLabel,
          note
        };
        results.push(evalRow);

        if (options.verbose) {
          console.log(
            `#${row.id} [${status}/${output.source}/${output.precision}] station=${stationErrorMeters}m -> agent=${agentErrorMeters}m (${agent.durationMs}ms, photon=${agent.photonCalls}, google=${agent.googleCalls}) "${output.matchedLabel}"${note ? ` (${note})` : ""}`
          );
        }
      } catch (error) {
        results.push({
          incidentId: row.id,
          stationErrorMeters,
          agentErrorMeters: stationErrorMeters,
          source: "station",
          precision: "station",
          status: "failed",
          photonCalls: 0,
          googleCalls: 0,
          offsetCalls: 0,
          steps: 0,
          durationMs: 0,
          totalTokens: 0,
          note: error instanceof Error ? error.message : String(error)
        });
        if (options.verbose) {
          console.error(`#${row.id} FAILED:`, error);
        }
      }
    }
  }

  await Promise.all(Array.from({ length: options.concurrency }, () => worker()));

  const stationErrors = results.map((r) => r.stationErrorMeters).sort((a, b) => a - b);
  const agentErrors = results.map((r) => r.agentErrorMeters).sort((a, b) => a - b);
  const googleUsedCount = results.filter((r) => r.googleCalls > 0).length;
  const totalGoogleCalls = results.reduce((sum, r) => sum + r.googleCalls, 0);
  const totalTokens = results.reduce((sum, r) => sum + r.totalTokens, 0);
  const pct = (count: number) =>
    results.length === 0 ? "0.0%" : `${((count / results.length) * 100).toFixed(1)}%`;

  console.log("\n=== Geocoding Evaluation Summary ===");
  console.log(`Incidents evaluated : ${results.length}`);
  console.log(
    `Station fallback    : median=${percentile(stationErrors, 50)}m  mean=${Math.round(mean(stationErrors))}m  p90=${percentile(stationErrors, 90)}m`
  );
  console.log(
    `Agent resolved      : median=${percentile(agentErrors, 50)}m  mean=${Math.round(mean(agentErrors))}m  p90=${percentile(agentErrors, 90)}m`
  );
  console.log(
    `Within threshold    : <=200m ${pct(results.filter((r) => r.agentErrorMeters <= 200).length)} | <=500m ${pct(results.filter((r) => r.agentErrorMeters <= 500).length)} | <=1km ${pct(results.filter((r) => r.agentErrorMeters <= 1000).length)} | <=2km ${pct(results.filter((r) => r.agentErrorMeters <= 2000).length)}`
  );
  console.log(
    `Status breakdown    : applied=${results.filter((r) => r.status === "applied").length} fallback=${results.filter((r) => r.status === "fallback").length} rejected=${results.filter((r) => r.status === "rejected").length} failed=${results.filter((r) => r.status === "failed").length}`
  );
  console.log(
    `Source breakdown    : photon=${results.filter((r) => r.source === "photon").length} google=${results.filter((r) => r.source === "google").length} station=${results.filter((r) => r.source === "station").length}`
  );
  console.log(
    `Google fallback     : ${googleUsedCount}/${results.length} incidents (${pct(googleUsedCount)}), ${totalGoogleCalls} total calls`
  );
  console.log(
    `Avg latency / steps : ${Math.round(mean(results.map((r) => r.durationMs)))}ms / ${mean(results.map((r) => r.steps)).toFixed(2)} steps | total tokens=${totalTokens}`
  );
}

main()
  .catch((error) => {
    console.error("eval:geocoding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
