import { createHash } from "node:crypto";

const COSTA_RICA_DATE_TIME_FORMAT = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
} as const;

const MAX_ARTICLE_CHARS = 8_000;

export interface StoryIncidentContext {
  incidentId: number;
  consecutive: string;
  title: string;
  isOpen: boolean;
  reportedAt: string;
  closedAt: string | null;
  address: string;
  location: string | null;
  importantDetails: string | null;
  responsibleStation: string | null;
  dispatchedStations: string[];
  dispatchedVehicles: Array<{
    internalNumber: string;
    type: string;
    stationName: string | null;
    dispatchedAt: string | null;
    arrivedAt: string | null;
    departedAt: string | null;
  }>;
}

export interface StorySourceArticle {
  articleId: number;
  outletName: string;
  title: string;
  url: string;
  publishedAt: string;
  contentText: string;
  contentHash: string;
}

export interface IncidentStoryInput {
  incident: StoryIncidentContext;
  articles: StorySourceArticle[];
}

function formatCrTimestamp(iso: string | null): string {
  if (!iso) return "(sin dato)";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Costa_Rica",
    ...COSTA_RICA_DATE_TIME_FORMAT
  }).format(date);
  return `${local} (hora Costa Rica)`;
}

/**
 * Computes a deterministic hash of the SIGAE operational context and linked article hashes
 * so stories are only regenerated when underlying facts or sources actually change.
 */
export function hashIncidentStoryInput(input: IncidentStoryInput): string {
  const hash = createHash("sha256");
  const normalized = {
    incidentId: input.incident.incidentId,
    title: input.incident.title,
    isOpen: input.incident.isOpen,
    closedAt: input.incident.closedAt,
    address: input.incident.address,
    importantDetails: input.incident.importantDetails,
    stationCount: input.incident.dispatchedStations.length,
    vehicleCount: input.incident.dispatchedVehicles.length,
    articles: [...input.articles]
      .sort((a, b) => a.articleId - b.articleId)
      .map((a) => ({ id: a.articleId, hash: a.contentHash }))
  };
  return hash.update(JSON.stringify(normalized)).digest("hex");
}

export function buildIncidentStoryPrompt(input: IncidentStoryInput): string {
  const { incident, articles } = input;
  const lines: string[] = [
    "## Datos operativos de SIGAE (Cuerpo de Bomberos de Costa Rica)",
    `- ID de incidente: ${incident.incidentId} (consecutivo ${incident.consecutive})`,
    `- Clasificación / título SIGAE: ${incident.title}`,
    `- Estado: ${incident.isOpen ? "Abierto (en atención)" : "Cerrado"}`,
    `- Reportado: ${formatCrTimestamp(incident.reportedAt)}`,
    ...(incident.closedAt ? [`- Cerrado: ${formatCrTimestamp(incident.closedAt)}`] : []),
    ...(incident.location ? [`- División territorial: ${incident.location}`] : []),
    `- Dirección registrada: ${incident.address || "(sin dirección)"}`,
    ...(incident.responsibleStation
      ? [`- Estación responsable: ${incident.responsibleStation}`]
      : []),
    ...(incident.dispatchedStations.length > 0
      ? [
          `- Estaciones despachadas (${incident.dispatchedStations.length}): ${incident.dispatchedStations.join(", ")}`
        ]
      : []),
    ...(incident.importantDetails ? [`- Notas operativas SIGAE: ${incident.importantDetails}`] : [])
  ];

  if (incident.dispatchedVehicles.length > 0) {
    lines.push(`- Unidades despachadas (${incident.dispatchedVehicles.length}):`);
    for (const v of incident.dispatchedVehicles.slice(0, 15)) {
      const parts = [
        `${v.internalNumber} (${v.type})`,
        v.stationName ? `estación ${v.stationName}` : null,
        v.dispatchedAt ? `despacho ${formatCrTimestamp(v.dispatchedAt)}` : null,
        v.arrivedAt ? `escena ${formatCrTimestamp(v.arrivedAt)}` : null
      ].filter(Boolean);
      lines.push(`  - ${parts.join(" · ")}`);
    }
  }

  lines.push("", `## Artículos de prensa vinculados (${articles.length})`);
  for (let i = 0; i < articles.length; i += 1) {
    const article = articles[i];
    if (!article) continue;
    const body = (
      article.contentText.length > MAX_ARTICLE_CHARS
        ? `${article.contentText.slice(0, MAX_ARTICLE_CHARS)}\n[...]`
        : article.contentText
    ).replace(/<\/article_body>/gi, "&lt;/article_body&gt;");
    lines.push(
      "",
      `### Fuente ${i + 1}: ${article.outletName}`,
      `- Título: ${article.title}`,
      `- Publicado: ${formatCrTimestamp(article.publishedAt)}`,
      `- URL: ${article.url}`,
      "<article_body>",
      body,
      "</article_body>"
    );
  }

  return lines.join("\n");
}
