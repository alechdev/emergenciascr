/**
 * Evaluates a decision model on a locally supplied, labelled set of keyword-matched news
 * articles from Costa Rican outlets.
 *
 * Each article is labelled either `incident` (a report about a specific real incident attended
 * by Bomberos de Costa Rica) or `meta` (politics, institutional news, aggregate statistics,
 * prevention advice...). The script asks the model two questions in one request:
 *
 *   1. `is_incident_report` (noul / yes-no probability)
 *   2. `category` (choice over six subject categories)
 *
 * and compares both predictions against the labels.
 *
 * The articles JSON is local-only (gitignored by default); pass `--articles` to keep it
 * outside the repository.
 *
 * Usage:
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... bun run --cwd apps/sync-v2 eval:news-gate
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... bun run --cwd apps/sync-v2 eval:news-gate --lang es
 *   EVAL_API_KEY=... EVAL_MODEL=... EVAL_BASE_URL=... bun run --cwd apps/sync-v2 eval:news-gate --threshold 0.5
 *
 * Environment:
 *   EVAL_API_KEY  required; bearer token for the gateway. Never hard-code it here.
 *   EVAL_MODEL    decision model id when --model is not passed.
 *   EVAL_BASE_URL gateway base URL including /v1 when --base-url is not passed.
 *
 * Flags:
 *   --model <id>        decision model id (defaults to EVAL_MODEL)
 *   --base-url <url>    gateway base URL including /v1 (defaults to EVAL_BASE_URL)
 *   --articles <path>   labelled articles JSON (default: ./articles.json next to this script)
 *   --lang <en|es>      language of the questions/instructions (default: en)
 *   --threshold <0..1>  noul probability threshold for predicting `incident` (default: 0.5)
 *   --sleep-ms <ms>     pause between requests (default: 350)
 *   --out <path>        where to write the full results JSON (default: ./results.json)
 *   --no-save           do not write a results file
 *   --verbose           print the raw model answers for each article
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Label = "incident" | "meta";

interface EvalArticle {
  id: string;
  outlet: string;
  outletName: string;
  label: Label;
  metaKind: string | null;
  title: string;
  url: string;
  publishedAt: string;
  content: string;
  wordCount: number;
  keywordHits: string[];
}

interface NoulQuestion {
  type: "noul";
  instructions: string;
  criteria: { true: string; false: string };
}

interface ChoiceQuestion {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
}

interface QuestionsBundle {
  is_incident_report: NoulQuestion;
  category: ChoiceQuestion;
}

interface DecisionAnswer {
  kind?: string;
  value?: number | string;
  confidence?: number;
  probabilities?: Record<string, number>;
}

interface DecisionUsage {
  prompt_tokens?: number;
  total_tokens?: number;
  cost?: number | { total_cost?: number };
}

interface DecisionResponse {
  id?: string;
  model?: string;
  answers?: Record<string, DecisionAnswer>;
  usage?: DecisionUsage;
  error?: { message?: string; code?: string } | string;
}

interface ArticleResult {
  id: string;
  outlet: string;
  outletName: string;
  label: Label;
  metaKind: string | null;
  title: string;
  url: string;
  pIncident: number | null;
  noulConfidence: number | null;
  predicted: Label | null;
  binaryCorrect: boolean | null;
  category: string | null;
  categoryProbability: number | null;
  categoryPredictedIncident: boolean | null;
  categoryCorrect: boolean | null;
  categoryProbabilities: Record<string, number> | null;
  model: string | null;
  promptTokens: number | null;
  costUsd: number | null;
  latencyMs: number;
  error?: string;
}

const EN_QUESTIONS: QuestionsBundle = {
  is_incident_report: {
    type: "noul",
    instructions:
      "Does this news article report on one or more specific, real-world incidents or emergencies in Costa Rica that were attended by the Cuerpo de Bomberos de Costa Rica (Costa Rican firefighters) — such as fires, rescues, traffic accidents, hazardous-material incidents, or similar?",
    criteria: {
      true: "The article's main subject is a concrete, specific incident or emergency attended by Bomberos de Costa Rica (for example a fire at a specific place, a rescue, a traffic accident, a gas leak, etc.), whether it happened recently or in the past.",
      false:
        "The article's main subject is not a specific incident attended by Bomberos: it is institutional or political news (contracts, purchases, budgets, investigations), aggregate statistics or yearly balances, prevention advice or public alerts, opinion or analysis, an event outside Costa Rica or unrelated to Bomberos, or it only mentions Bomberos or incidents in passing."
    }
  },
  category: {
    type: "choice",
    instructions: "Which category best describes the main subject of this article?",
    criteria: {
      incident_report:
        "A report about one or more specific, real-world incidents or emergencies attended by Bomberos de Costa Rica (fires, rescues, accidents, hazardous materials, etc.).",
      politics_or_institutional:
        "Institutional, political, contractual, budget, procurement, or legal news about the Cuerpo de Bomberos or related authorities.",
      statistics_or_balance:
        "Aggregate statistics, yearly or monthly balances, or trend reports about incidents or the work of Bomberos, without focusing on one specific incident.",
      prevention_or_advice:
        "Prevention campaigns, safety recommendations, public alerts, or advice to the public.",
      opinion_or_analysis: "Opinion columns, editorials, analysis, or non-news commentary.",
      other:
        "Anything else (including international incidents not attended by Costa Rica's Bomberos, sports, entertainment, etc.)."
    }
  }
};

const ES_QUESTIONS: QuestionsBundle = {
  is_incident_report: {
    type: "noul",
    instructions:
      "¿Este artículo de noticias reporta sobre uno o más incidentes o emergencias específicos y reales ocurridos en Costa Rica que fueron atendidos por el Cuerpo de Bomberos de Costa Rica (por ejemplo, incendios, rescates, accidentes de tránsito, incidentes con materiales peligrosos o similares)?",
    criteria: {
      true: "El tema principal del artículo es un incidente o emergencia concreto y específico atendido por Bomberos de Costa Rica (por ejemplo, un incendio en un lugar específico, un rescate, un accidente de tránsito, una fuga de gas), ya sea ocurrido recientemente o en el pasado.",
      false:
        "El tema principal del artículo no es un incidente específico atendido por Bomberos: se trata de noticias institucionales o políticas (contratos, compras, presupuestos, investigaciones), estadísticas agregadas o balances anuales, consejos de prevención o alertas públicas, opinión o análisis, un evento fuera de Costa Rica o no relacionado con Bomberos, o solo menciona a Bomberos o a incidentes de pasada."
    }
  },
  category: {
    type: "choice",
    instructions: "¿Cuál categoría describe mejor el tema principal de este artículo?",
    criteria: {
      incident_report:
        "Reporte sobre uno o más incidentes o emergencias específicos y reales atendidos por Bomberos de Costa Rica (incendios, rescates, accidentes, materiales peligrosos, etc.).",
      politics_or_institutional:
        "Noticias institucionales, políticas, contractuales, presupuestarias, de compras, licitaciones o legales sobre el Cuerpo de Bomberos o autoridades relacionadas.",
      statistics_or_balance:
        "Estadísticas agregadas, balances anuales o mensuales, o informes de tendencias sobre incidentes o la labor de Bomberos, sin centrarse en un incidente específico.",
      prevention_or_advice:
        "Campañas de prevención, recomendaciones de seguridad, alertas o consejos al público.",
      opinion_or_analysis:
        "Columnas de opinión, editoriales, análisis o comentarios no periodísticos.",
      other:
        "Cualquier otro tema (incluidos incidentes internacionales no atendidos por Bomberos de Costa Rica, deportes, entretenimiento, etc.)."
    }
  }
};

interface CliOptions {
  model: string | null;
  baseUrl: string | null;
  articlesPath: string;
  lang: "en" | "es";
  threshold: number;
  sleepMs: number;
  out: string | null;
  verbose: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    model: null,
    baseUrl: null,
    articlesPath: fileURLToPath(new URL("./articles.json", import.meta.url)),
    lang: "en",
    threshold: 0.5,
    sleepMs: 350,
    out: fileURLToPath(new URL("./results.json", import.meta.url)),
    verbose: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i] ?? "";
    if (raw === "--verbose" || raw === "-v") {
      options.verbose = true;
      continue;
    }
    if (raw === "--no-save") {
      options.out = null;
      continue;
    }
    const [flag, inlineValue] = raw.includes("=") ? raw.split(/=(.*)/s, 2) : [raw, undefined];
    const readValue = (): string | undefined => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        i += 1;
        return next;
      }
      return undefined;
    };
    switch (flag) {
      case "--model": {
        const value = readValue();
        if (value) options.model = value;
        break;
      }
      case "--base-url": {
        const value = readValue();
        if (value) options.baseUrl = value;
        break;
      }
      case "--articles": {
        const value = readValue();
        if (value) options.articlesPath = value;
        break;
      }
      case "--lang": {
        const value = readValue();
        if (value === "en" || value === "es") options.lang = value;
        else throw new Error("--lang must be 'en' or 'es'");
        break;
      }
      case "--threshold": {
        const value = Number(readValue());
        if (!Number.isFinite(value) || value < 0 || value > 1) {
          throw new Error("--threshold must be a number between 0 and 1");
        }
        options.threshold = value;
        break;
      }
      case "--sleep-ms": {
        const value = Number(readValue());
        if (Number.isFinite(value) && value >= 0) options.sleepMs = value;
        break;
      }
      case "--out": {
        const value = readValue();
        if (value) options.out = value;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${raw}`);
    }
  }
  return options;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildState(article: EvalArticle): string {
  return [
    `Medio: ${article.outletName}`,
    `Fecha de publicación: ${article.publishedAt}`,
    `Título: ${article.title}`,
    "",
    "Cuerpo del artículo:",
    article.content
  ].join("\n");
}

function costOf(usage: DecisionUsage | undefined): number | null {
  if (!usage) return null;
  if (typeof usage.cost === "number") return usage.cost;
  if (usage.cost && typeof usage.cost.total_cost === "number") return usage.cost.total_cost;
  return null;
}

async function callDecisionModel(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  state: string;
  questions: QuestionsBundle;
}): Promise<{ response: DecisionResponse; latencyMs: number }> {
  const url = `${params.baseUrl.replace(/\/+$/, "")}/decisions`;
  const body = JSON.stringify({
    model: params.model,
    state: params.state,
    questions: params.questions
  });
  const startedAt = performance.now();

  let lastError: string | null = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "emergenciascr-news-gate-eval/0.1 (+https://emergenciascr.com)"
        },
        body,
        signal: AbortSignal.timeout(90_000)
      });
      const text = await response.text();
      if (response.ok) {
        const parsed = JSON.parse(text) as DecisionResponse;
        return { response: parsed, latencyMs: Math.round(performance.now() - startedAt) };
      }
      lastError = `HTTP ${response.status}: ${text.slice(0, 300)}`;
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < 4) await sleep(2_000 * attempt);
  }
  throw new Error(lastError ?? "decision request failed");
}

function evaluateAnswers(
  answers: Record<string, DecisionAnswer> | undefined,
  label: Label,
  threshold: number
): Pick<
  ArticleResult,
  | "pIncident"
  | "noulConfidence"
  | "predicted"
  | "binaryCorrect"
  | "category"
  | "categoryProbability"
  | "categoryPredictedIncident"
  | "categoryCorrect"
  | "categoryProbabilities"
> {
  const noul = answers?.is_incident_report;
  const category = answers?.category;
  const pIncident =
    typeof noul?.value === "number" && Number.isFinite(noul.value) ? noul.value : null;

  const categoryValue = typeof category?.value === "string" ? category.value : null;
  const probabilities = category?.probabilities ?? null;
  const categoryProbability =
    categoryValue && probabilities && typeof probabilities[categoryValue] === "number"
      ? probabilities[categoryValue]
      : typeof category?.confidence === "number"
        ? category.confidence
        : null;

  if (pIncident === null) {
    return {
      pIncident: null,
      noulConfidence: null,
      predicted: null,
      binaryCorrect: null,
      category: categoryValue,
      categoryProbability,
      categoryPredictedIncident: null,
      categoryCorrect: null,
      categoryProbabilities: probabilities
    };
  }

  const predicted: Label = pIncident >= threshold ? "incident" : "meta";
  const categoryPredictedIncident =
    categoryValue === null ? null : categoryValue === "incident_report";
  return {
    pIncident,
    noulConfidence: typeof noul?.confidence === "number" ? noul.confidence : null,
    predicted,
    binaryCorrect: predicted === label,
    category: categoryValue,
    categoryProbability,
    categoryPredictedIncident,
    categoryCorrect:
      categoryPredictedIncident === null
        ? null
        : categoryPredictedIncident === (label === "incident"),
    categoryProbabilities: probabilities
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function fmtProb(value: number | null): string {
  return value === null ? "  n/a " : value.toFixed(3);
}

function buildSummary(results: ArticleResult[], threshold: number) {
  const known = results.filter(
    (r): r is ArticleResult & { pIncident: number; predicted: Label } =>
      r.pIncident !== null && r.predicted !== null
  );
  const tp = known.filter((r) => r.label === "incident" && r.predicted === "incident").length;
  const fn = known.filter((r) => r.label === "incident" && r.predicted === "meta").length;
  const fp = known.filter((r) => r.label === "meta" && r.predicted === "incident").length;
  const tn = known.filter((r) => r.label === "meta" && r.predicted === "meta").length;
  const total = known.length;
  const accuracy = total === 0 ? 0 : (tp + tn) / total;
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  const categoryKnown = results.filter((r) => r.categoryCorrect !== null);
  const categoryAccuracy =
    categoryKnown.length === 0
      ? 0
      : categoryKnown.filter((r) => r.categoryCorrect).length / categoryKnown.length;

  const incidentScores = known.filter((r) => r.label === "incident").map((r) => r.pIncident);
  const metaScores = known.filter((r) => r.label === "meta").map((r) => r.pIncident);
  const latencies = results.map((r) => r.latencyMs);
  const promptTokens = results.reduce((sum, r) => sum + (r.promptTokens ?? 0), 0);
  const totalCost = results.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);

  // How well the noul score separates the two classes at different cutoffs.
  const thresholdSweep = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95].map((cutoff) => ({
    threshold: cutoff,
    incidentsKept: incidentScores.filter((p) => p >= cutoff).length,
    incidentsTotal: incidentScores.length,
    metaLeaked: metaScores.filter((p) => p >= cutoff).length,
    metaTotal: metaScores.length
  }));

  return {
    total: results.length,
    evaluated: total,
    errors: results.length - total,
    threshold,
    confusion: { tp, fp, tn, fn },
    binary: { accuracy, precision, recall, f1 },
    categoryAccuracy,
    separation: {
      minIncidentProbability: incidentScores.length ? Math.min(...incidentScores) : null,
      maxMetaProbability: metaScores.length ? Math.max(...metaScores) : null
    },
    performance: {
      meanLatencyMs: latencies.length
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0,
      medianLatencyMs: Math.round(median(latencies)),
      promptTokens,
      totalCostUsd: totalCost
    },
    thresholdSweep
  };
}

function pad(value: string, width: number): string {
  return value.length >= width ? value.slice(0, width) : value + " ".repeat(width - value.length);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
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

  const articles = JSON.parse(readFileSync(options.articlesPath, "utf8")) as EvalArticle[];
  const questions = options.lang === "es" ? ES_QUESTIONS : EN_QUESTIONS;

  console.log(`Model      : ${modelId}`);
  console.log(`Gateway    : ${baseUrl}`);
  console.log(`Questions  : ${options.lang.toUpperCase()} | threshold=${options.threshold}`);
  console.log(
    `Articles   : ${articles.length} (${articles.filter((a) => a.label === "incident").length} incident, ${articles.filter((a) => a.label === "meta").length} meta)`
  );
  console.log("");

  const results: ArticleResult[] = [];
  const modelsSeen = new Set<string>();

  for (const [index, article] of articles.entries()) {
    const base: ArticleResult = {
      id: article.id,
      outlet: article.outlet,
      outletName: article.outletName,
      label: article.label,
      metaKind: article.metaKind,
      title: article.title,
      url: article.url,
      pIncident: null,
      noulConfidence: null,
      predicted: null,
      binaryCorrect: null,
      category: null,
      categoryProbability: null,
      categoryPredictedIncident: null,
      categoryCorrect: null,
      categoryProbabilities: null,
      model: null,
      promptTokens: null,
      costUsd: null,
      latencyMs: 0
    };

    let result: ArticleResult;
    try {
      const { response, latencyMs } = await callDecisionModel({
        baseUrl,
        apiKey,
        model: modelId,
        state: buildState(article),
        questions
      });
      const answers = response.answers;
      if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
        const err = response.error
          ? JSON.stringify(response.error)
          : "response has no answers object";
        throw new Error(err);
      }
      if (response.model) modelsSeen.add(response.model);
      const evaluated = evaluateAnswers(answers, article.label, options.threshold);
      result = {
        ...base,
        ...evaluated,
        model: response.model ?? null,
        promptTokens: response.usage?.prompt_tokens ?? response.usage?.total_tokens ?? null,
        costUsd: costOf(response.usage),
        latencyMs
      };
      if (options.verbose) {
        console.log(`  raw[${article.id}]:`, JSON.stringify(answers));
      }
    } catch (error) {
      result = {
        ...base,
        latencyMs: 0,
        error: error instanceof Error ? error.message : String(error)
      };
    }
    results.push(result);

    const status = result.error
      ? "ERROR"
      : result.binaryCorrect === null
        ? "n/a"
        : result.binaryCorrect
          ? "ok"
          : "WRONG";
    const categoryStatus =
      result.categoryCorrect === null ? "n/a" : result.categoryCorrect ? "ok" : "WRONG";
    console.log(
      `[${String(index + 1).padStart(2, "0")}/${articles.length}] ${pad(result.id, 22)} gold=${pad(result.label, 8)} ` +
        `p=${fmtProb(result.pIncident)} pred=${pad(result.predicted ?? "-", 8)} ${pad(status, 5)} ` +
        `| cat=${pad(result.category ?? "-", 26)} ${pad(categoryStatus, 5)} ` +
        `| ${String(result.latencyMs).padStart(5)} ms | ${result.promptTokens ?? 0} tok`
    );
    if (result.error) console.log(`        error: ${result.error}`);
    if (index < articles.length - 1 && options.sleepMs > 0) await sleep(options.sleepMs);
  }

  const summary = buildSummary(results, options.threshold);

  console.log("\n=== Decision-model news-gate evaluation ===");
  console.log(`Models answering : ${[...modelsSeen].join(", ") || "(none)"}`);
  console.log(
    `Evaluated          : ${summary.evaluated}/${summary.total} (errors: ${summary.errors})`
  );
  console.log(`Binary gate (noul, threshold ${summary.threshold})`);
  console.log(
    `  Confusion        : TP=${summary.confusion.tp} FP=${summary.confusion.fp} TN=${summary.confusion.tn} FN=${summary.confusion.fn}`
  );
  console.log(
    `  Accuracy         : ${pct(summary.binary.accuracy)}  precision=${pct(summary.binary.precision)}  recall=${pct(summary.binary.recall)}  F1=${summary.binary.f1.toFixed(3)}`
  );
  console.log(`  Category (choice) accuracy: ${pct(summary.categoryAccuracy)}`);
  console.log(
    `  p(incident): lowest incident=${fmtProb(summary.separation.minIncidentProbability)}  highest meta=${fmtProb(summary.separation.maxMetaProbability)}`
  );
  console.log(
    `  Latency          : mean=${summary.performance.meanLatencyMs} ms  median=${summary.performance.medianLatencyMs} ms`
  );
  console.log(
    `  Usage            : ${summary.performance.promptTokens} prompt tokens, $${summary.performance.totalCostUsd.toFixed(6)} total`
  );
  console.log("  Threshold sweep (noul):");
  for (const row of summary.thresholdSweep) {
    console.log(
      `    p >= ${row.threshold.toFixed(2)} -> incidents kept ${row.incidentsKept}/${row.incidentsTotal}, metas leaked ${row.metaLeaked}/${row.metaTotal}`
    );
  }

  if (options.out) {
    const payload = {
      evaluatedAt: new Date().toISOString(),
      gateway: baseUrl,
      requestedModel: modelId,
      modelsSeen: [...modelsSeen],
      language: options.lang,
      threshold: options.threshold,
      questions,
      summary,
      results
    };
    writeFileSync(options.out, JSON.stringify(payload, null, 2));
    console.log(`\nResults written to ${options.out}`);
  }
}

await main();
