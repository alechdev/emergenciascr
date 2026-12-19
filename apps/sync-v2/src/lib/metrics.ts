import { type Attributes, type ObservableCallback, metrics } from "@opentelemetry/api";

import type { Queue } from "bullmq";

/**
 * Sync metrics (spec section 4.2). No incident IDs in attributes, to keep cardinality
 * bounded; those go in logs and spans. Durations are in seconds.
 *
 * Instruments are created when this module is first imported, which must be after
 * telemetry started (see `instrumentation.ts`).
 */
const meter = metrics.getMeter("sync-v2");

export const jobDuration = meter.createHistogram("sync.job.duration", {
  description: "Job processing time by queue and outcome",
  unit: "s",
  advice: { explicitBucketBoundaries: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300, 900] }
});

export const incidentsDiscovered = meter.createCounter("sync.incidents.discovered", {
  description: "Incidents seen for the first time by discovery"
});

export const discoveryDelay = meter.createHistogram("sync.discovery.delay", {
  description: "Time from the SIGAE incident time to the sync first seeing it",
  unit: "s",
  advice: { explicitBucketBoundaries: [15, 30, 60, 120, 300, 600, 1800, 3600, 21600, 86400] }
});

export const pollResults = meter.createCounter("sync.poll.results", {
  description: "Incident polls by result (ok, partial, not_found, failed)"
});

export const pollLag = meter.createHistogram("sync.poll.lag", {
  description: "Poll start time minus its scheduled time",
  unit: "s",
  advice: { explicitBucketBoundaries: [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 900, 3600] }
});

export const changesDetected = meter.createCounter("sync.changes", {
  description: "Field-level changes to synced data, by entity, field and kind"
});

export const anomaliesDetected = meter.createCounter("sync.anomalies", {
  description: "Anomalies recorded, by code"
});

export const geocodeResults = meter.createCounter("sync.geocode.results", {
  description: "Geocoding runs by status, source and precision"
});

export const geocodeToolCalls = meter.createCounter("sync.geocode.tool_calls", {
  description: "Geocoding tool invocations by tool (photon, google, offset)"
});

export const geocodeTokens = meter.createCounter("sync.geocode.tokens", {
  description: "Geocoding LLM tokens by type (uncached_input, cached_input, output)"
});

export const geocodeDecisionChecks = meter.createCounter("sync.geocode.decisions", {
  description: "Re-geocoding decision model checks by outcome (rerun, skip, error)"
});

export const newsArticlesFetched = meter.createCounter("sync.news.articles.fetched", {
  description: "News articles ingested by outlet and prefilter outcome"
});

export const newsGateResults = meter.createCounter("sync.news.gate.results", {
  description: "News decision-gate outcomes by outlet and decision (pass, reject, fail_open, error)"
});

export const newsMatchResults = meter.createCounter("sync.news.match.results", {
  description: "News incident-matching outcomes by outlet and status (matched, unmatched, failed)"
});

export const newsMatchTokens = meter.createCounter("sync.news.match.tokens", {
  description: "News incident-matching LLM tokens by type (input, output)"
});

export const newsStoryResults = meter.createCounter("sync.news.story.results", {
  description: "Synthesized incident story outcomes by status (published, gated, failed)"
});

export const newsStoryTokens = meter.createCounter("sync.news.story.tokens", {
  description: "Synthesized incident story LLM tokens by type (input, output)"
});

/**
 * Reports tracked incidents per phase (from `incident_sync_state`) on every metric
 * collection. Call the returned function before closing the database.
 */
export function observeIncidentPhases(
  countByPhase: () => Promise<Record<string, number>>
): () => void {
  const gauge = meter.createObservableGauge("sync.incidents", {
    description: "Tracked incidents by sync phase"
  });
  const callback: ObservableCallback = async (result) => {
    try {
      const counts = await countByPhase();
      for (const [phase, value] of Object.entries(counts)) result.observe(value, { phase });
    } catch {
      // Database unavailable: skip this collection; the health check reports it.
    }
  };
  gauge.addCallback(callback);
  return () => gauge.removeCallback(callback);
}

const referenceLastSuccess = new Map<string, number>();

meter
  .createObservableGauge("sync.reference.last_success", {
    description: "Unix time of the last successful reference sync, by kind",
    unit: "s"
  })
  .addCallback((result) => {
    for (const [kind, seconds] of referenceLastSuccess) result.observe(seconds, { kind });
  });

export function recordReferenceSuccess(kind: string, at = Date.now()): void {
  referenceLastSuccess.set(kind, Math.floor(at / 1000));
}

const QUEUE_STATES = [
  "waiting",
  "paused",
  "active",
  "delayed",
  "prioritized",
  "waiting-children",
  "completed",
  "failed"
] as const;

/**
 * Reports BullMQ job counts per queue and state on every metric collection. Call the returned
 * function before closing the queues: the final flush at shutdown collects once more.
 */
export function observeQueues(queues: readonly Queue[]): () => void {
  const gauge = meter.createObservableGauge("sync.queue.jobs", {
    description: "BullMQ jobs by queue and state"
  });
  const callback: ObservableCallback = async (result) => {
    await Promise.all(
      queues.map(async (queue) => {
        try {
          const counts = await queue.getJobCounts(...QUEUE_STATES);
          for (const state of QUEUE_STATES) {
            const attributes: Attributes = { queue: queue.name, state };
            result.observe(counts[state] ?? 0, attributes);
          }
        } catch {
          // Redis unavailable: skip this collection; the health check reports it.
        }
      })
    );
  };
  gauge.addCallback(callback);
  return () => gauge.removeCallback(callback);
}
