/**
 * Cheap, deterministic keyword prefilter for Spanish Costa Rican news articles.
 *
 * Only *shortlists* articles for the decision-model gate — never decides relevance on its own.
 * Articles that don't match any emergency/Bomberos keyword skip AI calls completely.
 */

interface KeywordRule {
  readonly label: string;
  readonly pattern: RegExp;
}

const KEYWORD_RULES: readonly KeywordRule[] = [
  { label: "bomberos", pattern: /\bbomber(?:o|os|a|as)\b/ },
  { label: "incendio", pattern: /\bincendio(?:s)?\b/ },
  { label: "fuego", pattern: /\bfuego\b/ },
  { label: "llamas", pattern: /\bllamas\b/ },
  { label: "rescate", pattern: /\brescat(?:e|es|an|o|aron|ado|ada|ados|adas|ar|istas?)\b/ },
  { label: "derrumbe", pattern: /\bderrumbe(?:s)?\b/ },
  { label: "deslizamiento", pattern: /\bdeslizamiento(?:s)?\b/ },
  { label: "inundacion", pattern: /\binundaci(?:on|ones)\b/ },
  { label: "desbordamiento", pattern: /\bdesbordamiento(?:s)?\b/ },
  { label: "explosion", pattern: /\bexplosi(?:on|ones)\b/ },
  { label: "fuga de gas", pattern: /\bfuga(?:s)?\s+de\s+gas\b/ },
  { label: "materiales peligrosos", pattern: /\bmateriales\s+peligrosos\b/ },
  { label: "prensado", pattern: /\bprensad(?:o|a|os|as)\b/ },
  { label: "atrapado", pattern: /\batrapad(?:o|a|os|as)\b/ },
  { label: "cortocircuito", pattern: /\bcortocircuito(?:s)?\b/ },
  { label: "siniestro", pattern: /\bsiniestro(?:s)?\b/ },
  { label: "charral", pattern: /\bcharral(?:es)?\b/ },
  { label: "incendio forestal", pattern: /\bforestal(?:es)?\b/ },
  { label: "equipo hidraulico", pattern: /\bequipo\s+hidraulico\b/ },
  { label: "colapso", pattern: /\bcolapso\b/ }
];

/** URL path segments that indicate sponsored/advertorial content to drop before gating. */
const EXCLUDED_URL_PATTERNS: readonly RegExp[] = [/\/brandvoice\//i];

/** Strips diacritics and lowercases text for accent-insensitive matching. */
export function foldForKeywordSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export interface PrefilterResult {
  passed: boolean;
  keywordHits: string[];
  excludedReason?: string;
}

export function prefilterArticle(input: {
  canonicalUrl: string;
  title: string;
  excerpt?: string | null;
  contentText: string;
}): PrefilterResult {
  for (const pattern of EXCLUDED_URL_PATTERNS) {
    if (pattern.test(input.canonicalUrl)) {
      return { passed: false, keywordHits: [], excludedReason: "sponsored_url" };
    }
  }

  const combined = foldForKeywordSearch(
    [input.title, input.excerpt ?? "", input.contentText].join("\n")
  );

  const hits: string[] = [];
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(combined)) {
      hits.push(rule.label);
    }
  }

  return {
    passed: hits.length > 0,
    keywordHits: hits
  };
}
