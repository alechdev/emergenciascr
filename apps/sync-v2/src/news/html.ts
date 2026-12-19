import { createHash } from "node:crypto";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  iexcl: "¡",
  iquest: "¿",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  uuml: "ü",
  ntilde: "ñ",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  Uuml: "Ü",
  Ntilde: "Ñ",
  deg: "°",
  ordm: "º",
  ordf: "ª"
};

function safeFromCodePoint(code: number, fallback: string): string {
  if (
    !Number.isInteger(code) ||
    code < 0 ||
    code > 0x10ffff ||
    (code >= 0xd800 && code <= 0xdfff)
  ) {
    return fallback;
  }
  return String.fromCodePoint(code);
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return safeFromCodePoint(code, match);
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return safeFromCodePoint(code, match);
    }
    return NAMED_ENTITIES[entity] ?? match;
  });
}

/**
 * Converts article HTML into clean, readable plain text with paragraph breaks preserved.
 * Strips scripts, styles, iframes, and standard WordPress RSS boilerplate footers.
 */
export function htmlToPlainText(html: string): string {
  if (!html) return "";

  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    // Preserve paragraph/line breaks for block elements
    .replace(/<\/?(?:p|div|br|li|h[1-6]|blockquote|tr|article|section)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(stripped)
    // Strip WordPress RSS trailing boilerplate ("The post ... appeared first on ...")
    .replace(/\bThe post\b[\s\S]*?\bappeared first on\b[^\n]*/gi, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return decoded;
}

/**
 * Normalizes an article URL for deduplication: strips hash, tracking params (`utm_*`, `fbclid`,
 * `gclid`, `outputType`), and trailing slash (except root).
 */
export function normalizeCanonicalUrl(rawUrl: string): string {
  const url = new URL(rawUrl.trim());
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (
      lower.startsWith("utm_") ||
      lower === "fbclid" ||
      lower === "gclid" ||
      lower === "ref" ||
      lower === "source" ||
      lower === "outputtype"
    ) {
      url.searchParams.delete(key);
    }
  }
  url.hostname = url.hostname.toLowerCase();
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
  }
  return url.toString();
}

/** Stable SHA-256 content hash for idempotency and article-update detection. */
export function hashArticleContent(title: string, contentText: string): string {
  return createHash("sha256")
    .update(title.trim())
    .update("\n\n")
    .update(contentText.trim())
    .digest("hex");
}

export interface RssItem {
  title: string;
  link: string;
  guid: string | null;
  pubDate: Date | null;
  author: string | null;
  categories: string[];
  description: string | null;
  contentHtml: string | null;
  imageUrl: string | null;
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(trimmed);
  return cdata?.[1] ?? trimmed;
}

function extractFirstTag(xml: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i").exec(xml);
  if (match?.[1] === undefined) return null;
  return unwrapCdata(match[1]);
}

function extractAllTags(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "gi");
  const results: string[] = [];
  let match = regex.exec(xml);
  while (match !== null) {
    if (match[1] !== undefined) {
      const val = decodeHtmlEntities(unwrapCdata(match[1])).trim();
      if (val) results.push(val);
    }
    match = regex.exec(xml);
  }
  return results;
}

const IMAGE_URL_EXT_REGEX = /\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)/i;

function extractImageAttributeUrl(xml: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tagRegex = new RegExp(`<${escaped}\\b([^>]*)>`, "gi");
  let match = tagRegex.exec(xml);

  while (match !== null) {
    const attrs = match[1] ?? "";
    const urlMatch = /\burl=["']([^"']+)["']/i.exec(attrs);
    if (urlMatch?.[1]) {
      const rawUrl = decodeHtmlEntities(urlMatch[1]).trim();
      if (/^https?:\/\//i.test(rawUrl)) {
        const typeMatch = /\btype=["']([^"']+)["']/i.exec(attrs);
        const mediumMatch = /\bmedium=["']([^"']+)["']/i.exec(attrs);
        const typeVal = typeMatch?.[1]?.trim().toLowerCase() ?? "";
        const mediumVal = mediumMatch?.[1]?.trim().toLowerCase() ?? "";

        const isNonImage =
          (typeVal && !typeVal.startsWith("image/")) || (mediumVal && mediumVal !== "image");

        if (!isNonImage) {
          // For <enclosure>, require either an image/* type or an image URL extension.
          if (tagName.toLowerCase() === "enclosure") {
            if (typeVal.startsWith("image/") || IMAGE_URL_EXT_REGEX.test(rawUrl)) {
              return rawUrl;
            }
          } else {
            return rawUrl;
          }
        }
      }
    }
    match = tagRegex.exec(xml);
  }
  return null;
}

/**
 * Lightweight RSS 2.0 XML parser supporting CDATA, `<content:encoded>`, `<dc:creator>`,
 * `<enclosure>`, and `<media:content>`.
 */
export function parseRssFeed(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1];
    if (!block) {
      match = itemRegex.exec(xml);
      continue;
    }
    const titleRaw = extractFirstTag(block, "title");
    const linkRaw = extractFirstTag(block, "link");
    if (!titleRaw || !linkRaw) {
      match = itemRegex.exec(xml);
      continue;
    }

    const pubDateRaw = extractFirstTag(block, "pubDate");
    let pubDate: Date | null = null;
    if (pubDateRaw) {
      const parsed = new Date(pubDateRaw);
      if (!Number.isNaN(parsed.getTime())) {
        pubDate = parsed;
      }
    }

    const guid = extractFirstTag(block, "guid");
    const authorRaw =
      extractFirstTag(block, "dc:creator") ?? extractFirstTag(block, "author") ?? null;
    const descriptionRaw = extractFirstTag(block, "description");
    const contentEncoded = extractFirstTag(block, "content:encoded");
    const imageUrl =
      extractImageAttributeUrl(block, "media:content") ??
      extractImageAttributeUrl(block, "enclosure");

    items.push({
      title: decodeHtmlEntities(titleRaw).trim(),
      link: decodeHtmlEntities(linkRaw).trim(),
      guid: guid ? decodeHtmlEntities(guid).trim() : null,
      pubDate,
      author: authorRaw ? decodeHtmlEntities(authorRaw).trim() : null,
      categories: extractAllTags(block, "category"),
      description: descriptionRaw ? htmlToPlainText(descriptionRaw) || null : null,
      contentHtml: contentEncoded ?? descriptionRaw,
      imageUrl
    });

    match = itemRegex.exec(xml);
  }

  return items;
}
