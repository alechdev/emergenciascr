/**
 * Normalizes text for search matching: strips diacritics (`José` → `jose`) and lowercases it.
 * Every search surface normalizes both the query and the candidate text with this helper so
 * matching stays identical across the station, incident type and suggestion filters.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}
