import type { NewsOutlet } from "@emergenciascr/db/schema";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export const NEWS_SCRAPER_USER_AGENT =
  "Mozilla/5.0 (compatible; emergenciascr-news/0.1; +https://emergenciascr.com)";

export const NEWS_OUTLET_LABELS: Record<NewsOutlet, string> = {
  crhoy: "CRHoy",
  teletica: "Teletica",
  nacion: "La Nación",
  repretel: "Repretel",
  lateja: "La Teja",
  diarioextra: "Diario Extra",
  observador: "El Observador CR"
};

/** Normalized article returned by every outlet adapter. */
export interface ScrapedArticle {
  outlet: NewsOutlet;
  externalId: string | null;
  canonicalUrl: string;
  title: string;
  excerpt: string | null;
  contentText: string;
  section: string | null;
  author: string | null;
  imageUrl: string | null;
  publishedAt: Date;
  modifiedAt: Date | null;
}

export interface FetchOutletOptions {
  /** Only articles published strictly after this timestamp need to be fetched (best-effort). */
  since: Date | null;
  /** Maximum articles to return per poll. */
  limit?: number;
  fetchFn?: FetchLike;
  signal?: AbortSignal;
}

export interface NewsOutletAdapter {
  readonly outlet: NewsOutlet;
  readonly label: string;
  /** Minimum delay between HTTP requests to this outlet, in milliseconds. */
  readonly minRequestSpacingMs: number;
  fetchLatest(options: FetchOutletOptions): Promise<ScrapedArticle[]>;
}
