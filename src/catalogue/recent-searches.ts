/** Searches typed on this device, newest first ("Tìm gần đây"). */
export const RECENT_SEARCHES_STORAGE_KEY = "hn-search-recent-v1";
export const MAX_RECENT_SEARCHES = 8;

const normalize = (term: string): string => term.replace(/\s+/g, " ").trim();

export const addRecentSearch = (terms: string[], term: string): string[] => {
  const clean = normalize(term).slice(0, 80);
  if (clean.length < 2) return terms;
  const key = clean.toLocaleLowerCase("vi");
  return [clean, ...terms.filter((item) => item.toLocaleLowerCase("vi") !== key)].slice(0, MAX_RECENT_SEARCHES);
};

export const parseRecentSearches = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Stored newest first: replay oldest → newest so the newest ends on top.
    return parsed.filter((item): item is string => typeof item === "string")
      .reverse()
      .reduce<string[]>((terms, term) => addRecentSearch(terms, term), []);
  } catch {
    return [];
  }
};

export const readRecentSearches = (): string[] => {
  try { return typeof window === "undefined" ? [] : parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY)); }
  catch { return []; }
};

export const writeRecentSearches = (terms: string[]): void => {
  try {
    if (typeof window === "undefined") return;
    if (terms.length) window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(terms));
    else window.localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
  } catch { /* convenience only */ }
};
