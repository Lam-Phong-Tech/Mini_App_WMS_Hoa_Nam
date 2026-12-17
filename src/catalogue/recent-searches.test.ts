import { describe, expect, it } from "vitest";

import { addRecentSearch, MAX_RECENT_SEARCHES, parseRecentSearches } from "./recent-searches";

describe("recent searches", () => {
  it("keeps the newest first, de-duplicates ignoring case and caps the list", () => {
    let terms: string[] = [];
    for (let i = 0; i < MAX_RECENT_SEARCHES + 3; i += 1) terms = addRecentSearch(terms, `máy ${i}`);
    expect(terms).toHaveLength(MAX_RECENT_SEARCHES);
    terms = addRecentSearch(terms, "  MÁY   5 ");
    expect(terms[0]).toBe("MÁY 5");
    expect(terms.filter((term) => term.toLowerCase() === "máy 5")).toHaveLength(1);
    expect(addRecentSearch(terms, " a ")).toBe(terms);
  });

  it("reads back stored terms in order and drops junk", () => {
    expect(parseRecentSearches(JSON.stringify(["khoan", 5, "mài góc", "khoan"]))).toEqual(["khoan", "mài góc"]);
    expect(parseRecentSearches("{bad")).toEqual([]);
    expect(parseRecentSearches(null)).toEqual([]);
  });
});
