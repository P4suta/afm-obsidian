import { describe, expect, it } from "vitest";
import { AFM_SLUGS, filterSlugs, findSlugByAlias } from "./slugs";

describe("AFM_SLUGS catalogue", () => {
  it("is non-empty and frozen", () => {
    expect(AFM_SLUGS.length).toBeGreaterThan(0);
    expect(Object.isFrozen(AFM_SLUGS)).toBe(true);
  });

  it("has a unique canonical slug per entry", () => {
    const slugs = new Set(AFM_SLUGS.map((s) => s.slug));
    expect(slugs.size).toBe(AFM_SLUGS.length);
  });

  it("declares a known group for every entry", () => {
    const allowed = new Set(["break", "alignment", "container", "annotation", "ruby"]);
    for (const s of AFM_SLUGS) {
      expect(allowed.has(s.group)).toBe(true);
    }
  });

  it("provides at least one alias per entry", () => {
    for (const s of AFM_SLUGS) {
      expect(s.aliases.length).toBeGreaterThan(0);
    }
  });
});

describe("findSlugByAlias", () => {
  it("returns the slug matching an exact alias", () => {
    expect(findSlugByAlias("kp")?.slug).toBe("改ページ");
    expect(findSlugByAlias("改ページ")?.slug).toBe("改ページ");
  });

  it("returns undefined for an unknown alias", () => {
    expect(findSlugByAlias("nonexistent-shortcut")).toBeUndefined();
  });
});

describe("filterSlugs", () => {
  it("returns the full catalogue for an empty query", () => {
    expect(filterSlugs("")).toHaveLength(AFM_SLUGS.length);
  });

  it("matches by case-insensitive substring on aliases", () => {
    const matches = filterSlugs("ind");
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) {
      expect(m.aliases.some((a) => a.toLowerCase().includes("ind"))).toBe(true);
    }
  });

  it("finds slugs by Japanese alias substring", () => {
    const matches = filterSlugs("改");
    expect(matches.length).toBeGreaterThanOrEqual(3);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterSlugs("zzz-no-match")).toEqual([]);
  });
});
