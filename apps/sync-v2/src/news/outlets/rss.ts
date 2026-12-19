import { htmlToPlainText, normalizeCanonicalUrl, parseRssFeed } from "../html";
import {
  NEWS_OUTLET_LABELS,
  NEWS_SCRAPER_USER_AGENT,
  type FetchOutletOptions,
  type NewsOutletAdapter,
  type ScrapedArticle
} from "../types";

import type { NewsOutlet } from "@emergenciascr/db/schema";

const DEFAULT_TIMEOUT_MS = 20_000;

export interface RssOutletConfig {
  outlet: NewsOutlet;
  /** One or more RSS 2.0 feed URLs to fetch (deduped by canonical URL). */
  feedUrls: readonly string[];
  minRequestSpacingMs?: number;
  referer?: string;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new Error("Aborted"));
  }
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createRssAdapter(config: RssOutletConfig): NewsOutletAdapter {
  const minRequestSpacingMs = config.minRequestSpacingMs ?? 1_500;

  return {
    outlet: config.outlet,
    label: NEWS_OUTLET_LABELS[config.outlet],
    minRequestSpacingMs,

    async fetchLatest(options: FetchOutletOptions): Promise<ScrapedArticle[]> {
      const fetchFn = options.fetchFn ?? fetch;
      const byUrl = new Map<string, ScrapedArticle>();

      for (let i = 0; i < config.feedUrls.length; i += 1) {
        if (i > 0) {
          await sleep(minRequestSpacingMs, options.signal);
        }

        const feedUrl = config.feedUrls[i];
        if (!feedUrl) continue;
        const signal = options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(DEFAULT_TIMEOUT_MS)])
          : AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

        const response = await fetchFn(feedUrl, {
          headers: {
            Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            "User-Agent": NEWS_SCRAPER_USER_AGENT,
            ...(config.referer ? { Referer: config.referer } : {})
          },
          signal
        });

        if (!response.ok) {
          throw new Error(
            `RSS fetch for ${config.outlet} (${feedUrl}) failed with status ${response.status}`
          );
        }

        const xml = await response.text();
        const items = parseRssFeed(xml);

        for (const item of items) {
          if (!item.pubDate) continue;
          if (options.since && item.pubDate.getTime() <= options.since.getTime()) continue;

          let canonicalUrl: string;
          try {
            canonicalUrl = normalizeCanonicalUrl(item.link);
          } catch {
            continue;
          }

          if (byUrl.has(canonicalUrl)) continue;

          const contentText = htmlToPlainText(item.contentHtml ?? "");
          if (!item.title || !contentText) continue;

          byUrl.set(canonicalUrl, {
            outlet: config.outlet,
            externalId: item.guid,
            canonicalUrl,
            title: item.title,
            excerpt: item.description,
            contentText,
            section: item.categories[0] ?? null,
            author: item.author,
            imageUrl: item.imageUrl,
            publishedAt: item.pubDate,
            modifiedAt: null
          });
        }
      }

      const sorted = [...byUrl.values()].sort(
        (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()
      );
      return options.limit ? sorted.slice(0, options.limit) : sorted;
    }
  };
}
