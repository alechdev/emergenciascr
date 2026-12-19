import { decodeHtmlEntities, htmlToPlainText, normalizeCanonicalUrl } from "../html";
import {
  NEWS_OUTLET_LABELS,
  NEWS_SCRAPER_USER_AGENT,
  type FetchOutletOptions,
  type NewsOutletAdapter,
  type ScrapedArticle
} from "../types";

import type { NewsOutlet } from "@emergenciascr/db/schema";

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_LIMIT = 40;

interface WpEmbeddedMedia {
  source_url?: string;
  media_details?: {
    sizes?: Record<string, { source_url?: string; width?: number }>;
  };
}

interface WpRestPost {
  id?: number | string;
  date_gmt?: string;
  modified_gmt?: string;
  link?: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  content?: { rendered?: string };
  categories?: number[];
  _embedded?: {
    "wp:featuredmedia"?: WpEmbeddedMedia[];
  };
}

function extractWpFeaturedImageUrl(post: WpRestPost): string | null {
  const media = post._embedded?.["wp:featuredmedia"]?.[0];
  if (!media) return null;
  const sizes = media.media_details?.sizes;
  const preferred =
    sizes?.medium_large?.source_url ?? sizes?.large?.source_url ?? media.source_url ?? null;
  const trimmed = preferred?.trim();
  return trimmed && /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export interface WpRestOutletConfig {
  outlet: NewsOutlet;
  endpoint: string;
  minRequestSpacingMs?: number;
  defaultLimit?: number;
}

/** WordPress `date_gmt` is UTC without a trailing `Z` (e.g. `2026-12-18T23:18:26`). */
export function parseWpGmtDate(raw: string | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed) ? trimmed : `${trimmed}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function createWpRestAdapter(config: WpRestOutletConfig): NewsOutletAdapter {
  const defaultLimit = config.defaultLimit ?? DEFAULT_LIMIT;

  return {
    outlet: config.outlet,
    label: NEWS_OUTLET_LABELS[config.outlet],
    minRequestSpacingMs: config.minRequestSpacingMs ?? 1_500,

    async fetchLatest(options: FetchOutletOptions): Promise<ScrapedArticle[]> {
      const fetchFn = options.fetchFn ?? fetch;
      const limit = Math.min(Math.max(options.limit ?? defaultLimit, 1), 100);
      const url = new URL(config.endpoint);
      url.searchParams.set("per_page", String(limit));
      url.searchParams.set("orderby", "date");
      url.searchParams.set("order", "desc");
      url.searchParams.set("_embed", "wp:featuredmedia");
      url.searchParams.set(
        "_fields",
        "id,date_gmt,modified_gmt,link,title,excerpt,content,categories,_links,_embedded"
      );
      if (options.since) {
        url.searchParams.set("after", options.since.toISOString());
      }

      const signal = options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(DEFAULT_TIMEOUT_MS)])
        : AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

      const response = await fetchFn(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": NEWS_SCRAPER_USER_AGENT
        },
        signal
      });

      if (!response.ok) {
        throw new Error(`WP REST fetch for ${config.outlet} failed with status ${response.status}`);
      }

      const posts = (await response.json()) as WpRestPost[];
      if (!Array.isArray(posts)) {
        throw new Error(`WP REST fetch for ${config.outlet} returned non-array payload`);
      }

      const articles: ScrapedArticle[] = [];
      for (const post of posts) {
        const rawLink = post.link?.trim();
        const rawTitle = post.title?.rendered;
        const publishedAt = parseWpGmtDate(post.date_gmt);
        if (!rawLink || !rawTitle || !publishedAt) continue;

        const title = decodeHtmlEntities(htmlToPlainText(rawTitle)).trim();
        const contentText = htmlToPlainText(post.content?.rendered ?? "");
        const excerpt = htmlToPlainText(post.excerpt?.rendered ?? "") || null;
        if (!title || !contentText) continue;

        let canonicalUrl: string;
        try {
          canonicalUrl = normalizeCanonicalUrl(rawLink);
        } catch {
          continue;
        }

        articles.push({
          outlet: config.outlet,
          externalId: post.id !== undefined ? String(post.id) : null,
          canonicalUrl,
          title,
          excerpt,
          contentText,
          section: null,
          author: null,
          imageUrl: extractWpFeaturedImageUrl(post),
          publishedAt,
          modifiedAt: parseWpGmtDate(post.modified_gmt)
        });
      }

      return articles;
    }
  };
}
