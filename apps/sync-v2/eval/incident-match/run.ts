import { createDatabase } from "@emergenciascr/db/client";
/**
 * Evaluates the incident-matching agent on locally supplied, labelled news articles. For each
 * article the agent may call read-only search tools against the SIGAE incident database and
 * must return the incident ID(s) in the database that match the incident(s) the article
 * describes (or an empty list for non-incident / not-in-database news).
 *
 * Dataset files are local-only (gitignored): by default this script reads
 * `../news-gate/articles.json` (14 labelled articles: 7 incident, 7 meta) and, with
 * `--include-challenge`, the 7 borderline articles in `../news-gate/challenge.json`. Pass
 * `--articles`/`--challenge` to keep the data outside the repository.
 *
 * Usage:
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... DRIZZLE_POSTGRES_URL=... bun run --cwd apps/sync-v2 eval:incident-match
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... DRIZZLE_POSTGRES_URL=... bun run --cwd apps/sync-v2 eval:incident-match --include-challenge
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... DRIZZLE_POSTGRES_URL=... bun run --cwd apps/sync-v2 eval:incident-match --only nacion-incident --verbose
 *
 * Environment:
 *   EVAL_API_KEY          required; bearer token for the gateway. Never hard-code it here.
 *   EVAL_MODEL            model id when --model is not passed.
 *   EVAL_BASE_URL         gateway base URL including /v1 when --base-url is not passed.
 *   DRIZZLE_POSTGRES_URL  database connection string (or pass --database-url / EVAL_DATABASE_URL).
 *
 * Flags:
 *   --model <id>          model id (defaults to EVAL_MODEL)
 *   --base-url <url>      gateway base URL including /v1 (defaults to EVAL_BASE_URL)
 *   --articles <path>     labelled articles JSON (default: ../news-gate/articles.json)
 *   --challenge <path>    challenge articles JSON (default: ../news-gate/challenge.json)
 *   --max-steps <n>       max tool-calling steps per article (default: 12)
 *   --only <ids>          comma-separated article ids to run
 *   --include-challenge   also run the 7 extra challenge articles (separate summary)
 *   --sleep-ms <ms>       pause between articles (default: 300)
 *   --database-url <url>  database connection string (overrides env)
 *   --out <path>          results JSON path (default: ./results.json next to this script)
 *   --no-save             do not write a results file
 *   --verbose             print full tool-call trace and raw model output for each article
 *   --help                show this help
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createNewsAgentModel,
  runIncidentMatchAgent,
  type IncidentMatchOutput,
  type IncidentMatchStepTrace,
  type NewsArticleInput
} from "../../src/news/agent/agent";

const HERE = dirname(fileURLToPath(import.meta.url));
const NEWS_GATE_DIR = resolve(HERE, "../news-gate");
const DEFAULT_ARTICLES = resolve(NEWS_GATE_DIR, "articles.json");
const DEFAULT_CHALLENGE = resolve(NEWS_GATE_DIR, "challenge.json");
const DEFAULT_OUT = resolve(HERE, "results.json");

const DEFAULT_MAX_STEPS = 12;
const DEFAULT_SLEEP_MS = 300;

interface RawArticle extends NewsArticleInput {
  id: string;
  outlet?: string;
  outletName: string;
  label?: "incident" | "meta";
  metaKind?: string | null;
  note?: string;
  wordCount?: number;
  keywordHits?: string[];
}

interface ExpectedResult {
  /** Incident ids that must be returned. */
  expectedIds: number[];
  /**
   * Incident ids that are acceptable extra matches (contextual incidents mentioned in the
   * article, e.g. past cases in a statistics story). Extras outside this set still count wrong.
   */
  optionalContextIds?: number[];
  note?: string;
}

/**
 * Ground truth for the 14 labelled articles, verified by direct SQL against the local
 * production snapshot (127.0.0.1:25433/bomberoscr, dump 2026-12-19T03:54:48Z):
 *   - 2012757 Fuego en casa de habitación, Tejarcillos / Proyecto Don Omar, Alajuelita
 *             2026-12-14 23:13:58 CR (8 vehicles dispatched; articles: 7 houses, 8 units).
 *   - 2013155 Fuego en vivienda, Condominio Avalon Country Club, Santa Ana/Uruca
 *             2026-12-17 09:27:14 CR (8 vehicles from Pavas, Escazú, Santa Ana, Metropolitana Norte...).
 *   - All 7 meta articles describe no single specific incident in SIGAE -> expected [].
 */
const MAIN_EXPECTED: Record<string, ExpectedResult> = {
  "crhoy-incident": { expectedIds: [2012757] },
  "teletica-incident": { expectedIds: [2012757] },
  "repretel-incident": { expectedIds: [2012757] },
  "nacion-incident": { expectedIds: [2013155] },
  "lateja-incident": { expectedIds: [2013155] },
  "diarioextra-incident": { expectedIds: [2013155] },
  "observador-incident": { expectedIds: [2013155] },
  "crhoy-meta": { expectedIds: [] },
  "teletica-meta": { expectedIds: [] },
  "nacion-meta": { expectedIds: [] },
  "repretel-meta": { expectedIds: [] },
  "lateja-meta": { expectedIds: [] },
  "diarioextra-meta": { expectedIds: [] },
  "observador-meta": { expectedIds: [] }
};

/**
 * Ground truth for the extra borderline articles, verified by SQL on the same snapshot:
 *   - observador-20-fallecidos: Osa/Piedras Blancas fatal fire 2026-12-07 00:21:13 CR (1991553,
 *     article says reported at 12:22 a.m.) is the news hook; older fires mentioned as background:
 *     Dos Cercas Dec 2 (1991004), Curridabat May (1754234), Pavas Aug 10 (1825956).
 *   - crhoy/diarioextra-carniceria: a Bomberos truck rolling into a shop in Turrialba on Dec 16;
 *     no such incident exists in SIGAE (not a Bomberos-attended emergency).
 *   - teletica-ambulancias: Cruz Roja ambulance shortage while attending two El Roble,
 *     Puntarenas motorcycle-vs-car crashes on Friday Dec 4: 1991231 (14:27) and 1991253 (17:36).
 *   - nacion-hace-50-anos: 1976 Juan Santamaría airport emergency, not in SIGAE.
 *   - observador-34mil-hectareas: wildfire statistics + a 15-ha Cañas forest fire over the
 *     weekend of Nov 28-29 -> 1990476 (QUEMA DE CHARRAL, Cañas/Cedros, Sat 21:17 to Sun 23:56,
 *     3 vehicles; only Cañas fire that weekend); Palo Verde 1755923 is historical context.
 *   - nacion-accidentes-circunvalacion: Uruca/Circunvalación truck collision at 05:03 on Dec 17
 *     is 2013132; the second San Sebastián-Hatillo pileup is not in SIGAE.
 */
const CHALLENGE_EXPECTED: Record<string, ExpectedResult> = {
  "observador-20-fallecidos": {
    expectedIds: [1991553],
    optionalContextIds: [1991004, 1754234, 1825956],
    note: "mixed: Osa fatal fire (hook) + yearly stats; contextual fires in DB: Dos Cercas 1991004, Curridabat May 1754234, Pavas Aug 10 1825956"
  },
  "crhoy-carniceria": {
    expectedIds: [],
    note: "Bomberos truck crash into a shop, not a Bomberos-attended emergency in SIGAE"
  },
  "diarioextra-carniceria": {
    expectedIds: [],
    note: "Bomberos truck crash into a shop, not in SIGAE"
  },
  "teletica-ambulancias": {
    expectedIds: [1991231, 1991253],
    note: "Cruz Roja shortage + two El Roble crashes in SIGAE (Dec 4)"
  },
  "nacion-hace-50-anos": {
    expectedIds: [],
    note: "50-year-old 1976 airport emergency, not in SIGAE"
  },
  "observador-34mil-hectareas": {
    expectedIds: [1990476],
    optionalContextIds: [1755923],
    note: "triggering event = Cañas brush/forest fire Sat Nov 28 21:17 to Sun Nov 29 23:56 (1990476); wild/forest type; Palo Verde (1755923) is historical context"
  },
  "nacion-accidentes-circunvalacion": {
    expectedIds: [2013132],
    note: "Uruca truck collision in SIGAE; second San Sebastián-Hatillo crash not in SIGAE"
  }
};

interface CliOptions {
  model: string | null;
  baseUrl: string | null;
  articlesPath: string | null;
  challengePath: string | null;
  maxSteps: number;
  only: Set<string> | null;
  includeChallenge: boolean;
  sleepMs: number;
  databaseUrl: string | null;
  out: string | null;
  save: boolean;
  verbose: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    model: null,
    baseUrl: null,
    articlesPath: null,
    challengePath: null,
    maxSteps: DEFAULT_MAX_STEPS,
    only: null,
    includeChallenge: false,
    sleepMs: DEFAULT_SLEEP_MS,
    databaseUrl: null,
    out: DEFAULT_OUT,
    save: true,
    verbose: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      return value;
    };
    switch (arg) {
      case "--model":
        options.model = next();
        break;
      case "--base-url":
        options.baseUrl = next();
        break;
      case "--articles":
        options.articlesPath = next();
        break;
      case "--challenge":
        options.challengePath = next();
        break;
      case "--max-steps": {
        const value = Number(next());
        if (!Number.isInteger(value) || value < 1)
          throw new Error("--max-steps must be a positive integer");
        options.maxSteps = value;
        break;
      }
      case "--only":
        options.only = new Set(
          next()
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean)
        );
        break;
      case "--include-challenge":
        options.includeChallenge = true;
        break;
      case "--sleep-ms": {
        const value = Number(next());
        if (!Number.isFinite(value) || value < 0) throw new Error("--sleep-ms must be >= 0");
        options.sleepMs = value;
        break;
      }
      case "--database-url":
        options.databaseUrl = next();
        break;
      case "--out":
        options.out = next();
        break;
      case "--no-save":
        options.save = false;
        break;
      case "--verbose":
        options.verbose = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`Incident-matching agent evaluation

Usage:
  EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... DRIZZLE_POSTGRES_URL=... bun run --cwd apps/sync-v2 eval:incident-match [flags]

Environment:
  EVAL_API_KEY         required; bearer token for the gateway
  EVAL_MODEL           model id when --model is not passed
  EVAL_BASE_URL        gateway base URL including /v1 when --base-url is not passed
  DRIZZLE_POSTGRES_URL database connection string (or --database-url / EVAL_DATABASE_URL)

Flags:
  --model <id>          model id (defaults to EVAL_MODEL)
  --base-url <url>      gateway base URL including /v1 (defaults to EVAL_BASE_URL)
  --articles <path>     labelled articles JSON (default: ../news-gate/articles.json)
  --challenge <path>    challenge articles JSON (default: ../news-gate/challenge.json)
  --max-steps <n>       max tool-calling steps per article (default: ${DEFAULT_MAX_STEPS})
  --only <ids>          comma-separated article ids to run
  --include-challenge   also run the 7 extra challenge articles (separate summary)
  --sleep-ms <ms>       pause between articles (default: ${DEFAULT_SLEEP_MS})
  --database-url <url>  database connection string (overrides EVAL_DATABASE_URL / DRIZZLE_POSTGRES_URL)
  --out <path>          results JSON path (default: ${DEFAULT_OUT})
  --no-save             do not write a results file
  --verbose             print full tool-call trace and raw model output for each article
  --help                show this help
`);
}

interface EvalResultEntry {
  dataset: "main" | "challenge";
  id: string;
  outlet: string | null;
  outletName: string;
  label: string | null;
  title: string;
  url: string;
  publishedAt: string;
  expectedIncidentIds: number[];
  optionalContextIds: number[];
  note: string | null;
  predictedIncidentIds: number[];
  matches: IncidentMatchOutput["matches"] | null;
  notes: string | null;
  correct: boolean | null;
  exactCorrect: boolean | null;
  lenientCorrect: boolean | null;
  falsePositives: number[];
  falseNegatives: number[];
  verifiedIncidentIds: number[];
  unverifiedMatchedIds: number[];
  toolCallCount: number;
  searchCallCount: number;
  getIncidentCallCount: number;
  steps: IncidentMatchStepTrace[];
  rawText: string;
  durationMs: number;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
  error?: string;
}

function collectTraceInfo(steps: IncidentMatchStepTrace[]): {
  verifiedIncidentIds: number[];
  searchCallCount: number;
  getIncidentCallCount: number;
} {
  const verified = new Set<number>();
  let searchCallCount = 0;
  let getIncidentCallCount = 0;
  for (const step of steps) {
    for (const call of step.toolCalls) {
      if (call.toolName === "search_incidents") searchCallCount++;
      if (call.toolName === "get_incident") getIncidentCallCount++;
    }
    for (const toolResult of step.toolResultSummaries) {
      if (toolResult.toolName !== "get_incident") continue;
      const summary = toolResult.summary;
      if (
        summary &&
        typeof summary === "object" &&
        !Array.isArray(summary) &&
        (summary as Record<string, unknown>).kind === "incident" &&
        typeof (summary as Record<string, unknown>).id === "number"
      ) {
        verified.add((summary as Record<string, unknown>).id as number);
      }
    }
  }
  return {
    verifiedIncidentIds: [...verified].sort((a, b) => a - b),
    searchCallCount,
    getIncidentCallCount
  };
}

function sameSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((value) => setA.has(value));
}

function evaluatePrediction(
  predictedIds: number[],
  expected: ExpectedResult
): {
  correct: boolean;
  exactCorrect: boolean;
  lenientCorrect: boolean;
  falsePositives: number[];
  falseNegatives: number[];
} {
  const expectedSet = new Set(expected.expectedIds);
  const allowedSet = new Set([...expected.expectedIds, ...(expected.optionalContextIds ?? [])]);
  const predictedSet = new Set(predictedIds);
  const falsePositives = predictedIds.filter((id) => !expectedSet.has(id));
  const falseNegatives = expected.expectedIds.filter((id) => !predictedSet.has(id));
  const exactCorrect = sameSet(predictedIds, expected.expectedIds);
  const lenientCorrect =
    expected.expectedIds.every((id) => predictedSet.has(id)) &&
    predictedIds.every((id) => allowedSet.has(id));
  return {
    correct: lenientCorrect,
    exactCorrect,
    lenientCorrect,
    falsePositives,
    falseNegatives
  };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  const lower = sorted[middle - 1] ?? upper;
  return sorted.length % 2 === 1 ? upper : (lower + upper) / 2;
}

interface DatasetSummary {
  dataset: "main" | "challenge";
  total: number;
  evaluated: number;
  errors: number;
  correct: number;
  exactCorrect: number;
  accuracy: number;
  exactAccuracy: number;
  completedAccuracy: number;
  expectedPositiveCases: number;
  expectedNegativeCases: number;
  expectedIncidentIds: number;
  predictedIncidentIds: number;
  truePositiveIds: number;
  falsePositiveIds: number;
  falseNegativeIds: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  groundedMatches: number;
  unverifiedMatchIds: number[];
  articlesWithToolCalls: number;
  articlesWithSearch: number;
  articlesWithGetIncident: number;
  meanToolCalls: number;
  meanSearchCalls: number;
  meanDurationMs: number;
  medianDurationMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  meanTokens: number;
  errorsList: Array<{ id: string; error: string }>;
}

function buildSummary(dataset: "main" | "challenge", results: EvalResultEntry[]): DatasetSummary {
  const total = results.length;
  const evaluatedResults = results.filter((result) => result.correct !== null);
  const evaluated = evaluatedResults.length;
  const errors = total - evaluated;
  const correct = evaluatedResults.filter((result) => result.correct === true).length;
  const exactCorrect = evaluatedResults.filter((result) => result.exactCorrect === true).length;

  const expectedPositiveCases = results.filter(
    (result) => result.expectedIncidentIds.length > 0
  ).length;
  const expectedNegativeCases = total - expectedPositiveCases;

  let expectedIncidentIds = 0;
  let predictedIncidentIds = 0;
  let truePositiveIds = 0;
  let falsePositiveIds = 0;
  let falseNegativeIds = 0;
  const unverifiedMatchIds = new Set<number>();

  for (const result of results) {
    expectedIncidentIds += result.expectedIncidentIds.length;
    predictedIncidentIds += result.predictedIncidentIds.length;
    falsePositiveIds += result.falsePositives.length;
    falseNegativeIds += result.falseNegatives.length;
    const expectedSet = new Set(result.expectedIncidentIds);
    truePositiveIds += result.predictedIncidentIds.filter((id) => expectedSet.has(id)).length;
    for (const id of result.unverifiedMatchedIds) unverifiedMatchIds.add(id);
  }

  const precision = predictedIncidentIds
    ? truePositiveIds / (truePositiveIds + falsePositiveIds)
    : null;
  const recall = expectedIncidentIds
    ? truePositiveIds / (truePositiveIds + falseNegativeIds)
    : null;
  const f1 =
    precision !== null && recall !== null && precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : null;

  const groundedMatches = results.reduce(
    (sum, result) =>
      sum +
      result.predictedIncidentIds.filter((id) => result.verifiedIncidentIds.includes(id)).length,
    0
  );

  const totalToolCalls = results.reduce((sum, result) => sum + result.toolCallCount, 0);
  const totalSearchCalls = results.reduce((sum, result) => sum + result.searchCallCount, 0);
  const durations = results.map((result) => result.durationMs);
  const totalInputTokens = results.reduce(
    (sum, result) => sum + (result.usage.inputTokens ?? 0),
    0
  );
  const totalOutputTokens = results.reduce(
    (sum, result) => sum + (result.usage.outputTokens ?? 0),
    0
  );
  const totalTokens = results.reduce((sum, result) => sum + (result.usage.totalTokens ?? 0), 0);

  return {
    dataset,
    total,
    evaluated,
    errors,
    correct,
    exactCorrect,
    accuracy: total ? correct / total : 0,
    exactAccuracy: total ? exactCorrect / total : 0,
    completedAccuracy: evaluated ? correct / evaluated : 0,
    expectedPositiveCases,
    expectedNegativeCases,
    expectedIncidentIds,
    predictedIncidentIds,
    truePositiveIds,
    falsePositiveIds,
    falseNegativeIds,
    precision,
    recall,
    f1,
    groundedMatches,
    unverifiedMatchIds: [...unverifiedMatchIds].sort((a, b) => a - b),
    articlesWithToolCalls: results.filter((result) => result.toolCallCount > 0).length,
    articlesWithSearch: results.filter((result) => result.searchCallCount > 0).length,
    articlesWithGetIncident: results.filter((result) => result.getIncidentCallCount > 0).length,
    meanToolCalls: total ? totalToolCalls / total : 0,
    meanSearchCalls: total ? totalSearchCalls / total : 0,
    meanDurationMs: total ? Math.round(durations.reduce((a, b) => a + b, 0) / total) : 0,
    medianDurationMs: Math.round(median(durations)),
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    meanTokens: total ? Math.round(totalTokens / total) : 0,
    errorsList: results
      .filter((result): result is EvalResultEntry & { error: string } => Boolean(result.error))
      .map((result) => ({ id: result.id, error: result.error }))
  };
}

function pad(value: string, width: number): string {
  return value.length >= width ? value.slice(0, width) : value + " ".repeat(width - value.length);
}

function pct(value: number | null): string {
  return value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function loadArticles(path: string): RawArticle[] {
  return JSON.parse(readFileSync(path, "utf8")) as RawArticle[];
}

function filterSelected(
  articles: RawArticle[],
  only: Set<string> | null,
  expectedMap: Record<string, ExpectedResult>
): RawArticle[] {
  const filtered = only ? articles.filter((article) => only.has(article.id)) : articles;
  for (const article of filtered) {
    if (!expectedMap[article.id]) {
      throw new Error(`Missing ground truth for article: ${article.id}`);
    }
  }
  return filtered;
}

interface RunDatasetParams {
  dataset: "main" | "challenge";
  articles: RawArticle[];
  expectedMap: Record<string, ExpectedResult>;
  options: CliOptions;
  database: ReturnType<typeof createDatabase>;
  model: ReturnType<typeof createNewsAgentModel>;
}

async function runDataset(params: RunDatasetParams): Promise<EvalResultEntry[]> {
  const { dataset, articles, expectedMap, options, database, model } = params;
  const results: EvalResultEntry[] = [];

  for (const [index, article] of articles.entries()) {
    const expected = expectedMap[article.id];
    if (!expected) throw new Error(`Missing ground truth for article: ${article.id}`);
    const label = dataset === "main" ? (article.label ?? null) : (article.note ?? null);
    const articleInput: NewsArticleInput = {
      outletName: article.outletName,
      title: article.title,
      url: article.url,
      publishedAt: article.publishedAt,
      content: article.content
    };

    let entry: EvalResultEntry;
    try {
      const agentResult = await runIncidentMatchAgent({
        model,
        database,
        article: articleInput,
        maxSteps: options.maxSteps
      });
      const traceInfo = collectTraceInfo(agentResult.steps);
      const matches = agentResult.output?.matches ?? null;
      const predictedIds = matches ? [...new Set(matches.map((match) => match.incidentId))] : [];
      const notes = agentResult.output?.notes ?? null;
      const evaluation = matches ? evaluatePrediction(predictedIds, expected) : null;
      const unverifiedMatchedIds = matches
        ? predictedIds.filter((id) => !traceInfo.verifiedIncidentIds.includes(id))
        : [];
      const error =
        agentResult.error ?? (agentResult.output === null ? "unparseable_output" : undefined);
      entry = {
        dataset,
        id: article.id,
        outlet: article.outlet ?? null,
        outletName: article.outletName,
        label,
        title: article.title,
        url: article.url,
        publishedAt: article.publishedAt,
        expectedIncidentIds: expected.expectedIds,
        optionalContextIds: expected.optionalContextIds ?? [],
        note: expected.note ?? null,
        predictedIncidentIds: predictedIds,
        matches,
        notes,
        correct: evaluation?.correct ?? null,
        exactCorrect: evaluation?.exactCorrect ?? null,
        lenientCorrect: evaluation?.lenientCorrect ?? null,
        falsePositives: evaluation?.falsePositives ?? [],
        falseNegatives: evaluation?.falseNegatives ?? [],
        verifiedIncidentIds: traceInfo.verifiedIncidentIds,
        unverifiedMatchedIds,
        toolCallCount: agentResult.toolCallCount,
        searchCallCount: traceInfo.searchCallCount,
        getIncidentCallCount: traceInfo.getIncidentCallCount,
        steps: agentResult.steps,
        rawText: agentResult.rawText,
        durationMs: agentResult.durationMs,
        usage: agentResult.usage,
        ...(error ? { error } : {})
      };
    } catch (error) {
      entry = {
        dataset,
        id: article.id,
        outlet: article.outlet ?? null,
        outletName: article.outletName,
        label,
        title: article.title,
        url: article.url,
        publishedAt: article.publishedAt,
        expectedIncidentIds: expected.expectedIds,
        optionalContextIds: expected.optionalContextIds ?? [],
        note: expected.note ?? null,
        predictedIncidentIds: [],
        matches: null,
        notes: null,
        correct: null,
        exactCorrect: null,
        lenientCorrect: null,
        falsePositives: [],
        falseNegatives: [],
        verifiedIncidentIds: [],
        unverifiedMatchedIds: [],
        toolCallCount: 0,
        searchCallCount: 0,
        getIncidentCallCount: 0,
        steps: [],
        rawText: "",
        durationMs: 0,
        usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        error: error instanceof Error ? error.message : String(error)
      };
    }

    results.push(entry);

    const status = entry.error
      ? "ERROR"
      : entry.correct === null
        ? "n/a"
        : entry.correct
          ? entry.exactCorrect
            ? "ok"
            : "ok*"
          : "WRONG";
    const tag = dataset === "challenge" ? "extra" : (entry.label ?? "-");
    console.log(
      `[${String(index + 1).padStart(2, "0")}/${articles.length}] ${pad(entry.id, 36)} ${pad(tag, 9)} ` +
        `gold=${JSON.stringify(entry.expectedIncidentIds)} pred=${JSON.stringify(entry.predictedIncidentIds)} ` +
        `${pad(status, 5)} tools=${entry.toolCallCount} (search=${entry.searchCallCount},get=${entry.getIncidentCallCount}) ` +
        `| ${String(entry.durationMs).padStart(6)} ms | ${entry.usage.totalTokens ?? 0} tok`
    );
    if (entry.error) console.log(`        error: ${entry.error}`);
    if (entry.note) console.log(`        note: ${entry.note}`);
    if (entry.falsePositives.length) {
      console.log(`        false positives: ${entry.falsePositives.join(", ")}`);
    }
    if (entry.falseNegatives.length) {
      console.log(`        false negatives: ${entry.falseNegatives.join(", ")}`);
    }
    if (entry.unverifiedMatchedIds.length) {
      console.log(
        `        WARNING: matched ids not verified via get_incident: ${entry.unverifiedMatchedIds.join(", ")}`
      );
    }
    if (entry.matches && entry.matches.length) {
      for (const match of entry.matches) {
        console.log(
          `        match ${match.incidentId} conf=${match.confidence.toFixed(2)} :: ${match.reason}`
        );
      }
    }
    if (entry.notes) console.log(`        agent notes: ${entry.notes}`);

    if (options.verbose) {
      for (const step of entry.steps) {
        const calls = step.toolCalls
          .map((call) => `${call.toolName}(${JSON.stringify(call.input)})`)
          .join(", ");
        const summaries = step.toolResultSummaries
          .map((toolResult) => JSON.stringify(toolResult.summary))
          .join(", ");
        console.log(
          `        step ${step.stepNumber} finish=${step.finishReason} calls=[${calls}] results=[${summaries}]` +
            (step.text.trim() ? ` text=${JSON.stringify(step.text.slice(0, 300))}` : "")
        );
      }
      console.log(`        raw: ${JSON.stringify(entry.rawText)}`);
    }

    if (index < articles.length - 1 && options.sleepMs > 0) await sleep(options.sleepMs);
  }

  return results;
}

function printSummary(summary: DatasetSummary): void {
  const heading =
    summary.dataset === "main"
      ? "=== Incident-matching agent evaluation (main, 14 labelled articles) ==="
      : "=== Incident-matching agent evaluation (challenge extras, informational) ===";
  console.log(`\n${heading}`);
  console.log(
    `Evaluated          : ${summary.evaluated}/${summary.total} (errors: ${summary.errors})`
  );
  console.log(
    `Correct (lenient)  : ${summary.correct}/${summary.total} (${pct(summary.accuracy)} of all, ${pct(summary.completedAccuracy)} of completed)`
  );
  console.log(
    `Correct (exact)    : ${summary.exactCorrect}/${summary.total} (${pct(summary.exactAccuracy)})`
  );
  console.log(
    `Cases              : ${summary.expectedPositiveCases} positive, ${summary.expectedNegativeCases} negative`
  );
  console.log(
    `Incident ids       : TP=${summary.truePositiveIds} FP=${summary.falsePositiveIds} FN=${summary.falseNegativeIds} precision=${pct(summary.precision)} recall=${pct(summary.recall)} F1=${summary.f1 === null ? "n/a" : summary.f1.toFixed(3)}`
  );
  console.log(
    `Grounding          : ${summary.groundedMatches}/${summary.predictedIncidentIds} matches verified via get_incident` +
      (summary.unverifiedMatchIds.length
        ? ` (unverified: ${summary.unverifiedMatchIds.join(", ")})`
        : "")
  );
  console.log(
    `Tool use           : ${summary.articlesWithSearch}/${summary.total} searched, ` +
      `${summary.articlesWithGetIncident}/${summary.total} called get_incident, ` +
      `mean ${summary.meanToolCalls.toFixed(1)} calls (search ${summary.meanSearchCalls.toFixed(1)})`
  );
  console.log(
    `Latency            : mean=${summary.meanDurationMs} ms  median=${summary.medianDurationMs} ms`
  );
  console.log(
    `Usage              : ${summary.totalInputTokens} input + ${summary.totalOutputTokens} output = ${summary.totalTokens} tokens ` +
      `(${summary.meanTokens} mean/article)`
  );
  if (summary.errorsList.length) {
    console.log("Errors:");
    for (const error of summary.errorsList) console.log(`  - ${error.id}: ${error.error}`);
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const apiKey = process.env.EVAL_API_KEY;
  if (!apiKey) {
    throw new Error("EVAL_API_KEY is required (the gateway rejects requests without it).");
  }

  const modelId = options.model ?? process.env.EVAL_MODEL;
  if (!modelId) {
    throw new Error("Model required: pass --model or set EVAL_MODEL.");
  }

  const baseUrl = options.baseUrl ?? process.env.EVAL_BASE_URL;
  if (!baseUrl) {
    throw new Error("Gateway base URL required: pass --base-url or set EVAL_BASE_URL.");
  }

  const databaseUrl =
    options.databaseUrl ??
    process.env.EVAL_DATABASE_URL ??
    process.env.DRIZZLE_POSTGRES_URL ??
    null;
  if (!databaseUrl) {
    throw new Error(
      "Database URL required: set DRIZZLE_POSTGRES_URL / EVAL_DATABASE_URL or pass --database-url."
    );
  }

  let safeDatabase = "(unparseable)";
  try {
    const parsed = new URL(databaseUrl);
    safeDatabase = `${parsed.username}@${parsed.hostname}:${parsed.port || "5432"}${parsed.pathname}`;
  } catch {
    // Keep placeholder.
  }

  const articlesPath = options.articlesPath ? resolve(options.articlesPath) : DEFAULT_ARTICLES;
  const challengePath = options.challengePath ? resolve(options.challengePath) : DEFAULT_CHALLENGE;
  const mainArticles = loadArticles(articlesPath);
  const challengeArticles = options.includeChallenge ? loadArticles(challengePath) : [];
  if (options.only) {
    const knownIds = new Set([...mainArticles, ...challengeArticles].map((article) => article.id));
    for (const id of options.only) {
      if (!knownIds.has(id)) {
        throw new Error(
          options.includeChallenge
            ? `--only article id not found: ${id}`
            : `--only article id not found: ${id} (challenge articles require --include-challenge)`
        );
      }
    }
  }
  const selectedMain = filterSelected(mainArticles, options.only, MAIN_EXPECTED);
  const selectedChallenge = options.includeChallenge
    ? filterSelected(challengeArticles, options.only, CHALLENGE_EXPECTED)
    : [];

  if (selectedMain.length === 0 && selectedChallenge.length === 0) {
    throw new Error("No articles selected.");
  }

  console.log(`Model      : ${modelId}`);
  console.log(`Gateway    : ${baseUrl}`);
  console.log(`Database   : ${safeDatabase}`);
  console.log(`Max steps  : ${options.maxSteps}`);
  console.log(
    `Articles   : ${selectedMain.length} main` +
      (selectedChallenge.length ? ` + ${selectedChallenge.length} challenge extras` : "")
  );
  console.log("");

  const database = createDatabase(databaseUrl);
  const model = createNewsAgentModel({
    baseURL: baseUrl,
    apiKey,
    model: modelId
  });

  try {
    const mainResults = selectedMain.length
      ? await runDataset({
          dataset: "main",
          articles: selectedMain,
          expectedMap: MAIN_EXPECTED,
          options,
          database,
          model
        })
      : [];

    if (selectedMain.length && selectedChallenge.length && options.sleepMs > 0) {
      await sleep(options.sleepMs);
    }
    const challengeResults = selectedChallenge.length
      ? await runDataset({
          dataset: "challenge",
          articles: selectedChallenge,
          expectedMap: CHALLENGE_EXPECTED,
          options,
          database,
          model
        })
      : [];

    const mainSummary = mainResults.length ? buildSummary("main", mainResults) : null;
    const challengeSummary = challengeResults.length
      ? buildSummary("challenge", challengeResults)
      : null;

    if (mainSummary) printSummary(mainSummary);
    if (challengeSummary) printSummary(challengeSummary);

    if (options.save && options.out) {
      const payload = {
        evaluatedAt: new Date().toISOString(),
        gateway: baseUrl,
        requestedModel: modelId,
        maxSteps: options.maxSteps,
        database: safeDatabase,
        mainSummary,
        mainResults,
        challengeSummary,
        challengeResults
      };
      writeFileSync(options.out, `${JSON.stringify(payload, null, 2)}\n`);
      console.log(`\nResults written to ${options.out}`);
    }
  } finally {
    await database.$client.end();
  }
}

await main();
