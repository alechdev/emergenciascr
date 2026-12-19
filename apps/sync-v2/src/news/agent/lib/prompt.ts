/** Prompt construction for the news-article incident-matching agent. */

const COSTA_RICA_DATE_TIME_FORMAT = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
} as const;

export interface NewsArticleInput {
  outletName: string;
  title: string;
  url: string;
  publishedAt: string;
  content: string;
}

function formatPublishedAt(publishedAt: string): string {
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return publishedAt;
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Costa_Rica",
    ...COSTA_RICA_DATE_TIME_FORMAT
  }).format(date);
  return `${date.toISOString()} (${local} Costa Rica)`;
}

const MAX_ARTICLE_CHARS = 12_000;

function sanitizeArticleBody(content: string): string {
  const capped =
    content.length > MAX_ARTICLE_CHARS ? `${content.slice(0, MAX_ARTICLE_CHARS)}\n[...]` : content;
  return capped.replace(/<\/article_body>/gi, "&lt;/article_body&gt;");
}

export function buildIncidentMatchPrompt(article: NewsArticleInput): string {
  return [
    `Medio: ${article.outletName}`,
    `Fecha de publicación: ${formatPublishedAt(article.publishedAt)}`,
    `Título: ${article.title}`,
    `URL: ${article.url}`,
    "",
    "<article_body>",
    sanitizeArticleBody(article.content),
    "</article_body>"
  ].join("\n");
}
