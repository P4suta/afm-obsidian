import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  AFM_PATTERN_ID,
  AFM_SENTINEL_PATTERNS,
  AhoCorasick,
  getAfmSentinelMatcher,
  type MatchHit,
} from "./aho-corasick";

function collectHits(ac: AhoCorasick, text: string): MatchHit[] {
  const hits: MatchHit[] = [];
  ac.match(text, (h) => {
    hits.push(h);
  });
  return hits;
}

describe("AhoCorasick.fromPatterns", () => {
  it("rejects empty pattern lists", () => {
    expect(() => AhoCorasick.fromPatterns([])).toThrow(/at least one pattern/);
  });

  it("rejects empty patterns", () => {
    expect(() => AhoCorasick.fromPatterns(["abc", ""])).toThrow(/empty patterns/);
  });

  it("exposes the pattern count", () => {
    const ac = AhoCorasick.fromPatterns(["he", "she", "his", "hers"]);
    expect(ac.patternCount).toBe(4);
  });
});

describe("AhoCorasick.match — classical example", () => {
  // Aho & Corasick (1975) walked through this example:
  // patterns {he, she, his, hers} on text "ushers" produces
  //   she @ 1, he @ 2, hers @ 2.
  it("emits all overlapping matches in left-to-right order", () => {
    const knownPatterns = ["he", "she", "his", "hers"] as const;
    const ac = AhoCorasick.fromPatterns(knownPatterns);
    const hits = collectHits(ac, "ushers");
    const labelled = hits.map(
      (h) => `${knownPatterns[h.patternId] ?? `?${h.patternId}`}@${h.position}`,
    );
    expect(labelled).toContain("she@1");
    expect(labelled).toContain("he@2");
    expect(labelled).toContain("hers@2");
  });
});

describe("AhoCorasick.match — afm sentinel patterns", () => {
  const ac = getAfmSentinelMatcher();

  it("detects a single explicit ruby start", () => {
    const hits = collectHits(ac, "これは｜漢字《かんじ》です");
    const ids = hits.map((h) => h.patternId);
    expect(ids).toContain(AFM_PATTERN_ID.rubyExplicit);
    expect(ids).toContain(AFM_PATTERN_ID.angleOpen);
    expect(ids).toContain(AFM_PATTERN_ID.angleClose);
  });

  it("emits both 《 (length=1) and 《《 (length=2) at position 0 of '《《…'", () => {
    const hits = collectHits(ac, "《《text》》");
    const startsAt0 = hits.filter((h) => h.position === 0);
    const longest = startsAt0.reduce((acc, h) => (h.length > acc.length ? h : acc));
    expect(longest.patternId).toBe(AFM_PATTERN_ID.boutenOpen);
    expect(longest.length).toBe(2);
    expect(startsAt0.some((h) => h.patternId === AFM_PATTERN_ID.angleOpen && h.length === 1)).toBe(
      true,
    );
  });

  it("disambiguates ［＃ vs ※［＃ at the same end position", () => {
    const hits = collectHits(ac, "※［＃改ページ］");
    const at0 = hits.filter((h) => h.position === 0);
    expect(at0[0]?.patternId).toBe(AFM_PATTERN_ID.gaijiOpen);
    expect(at0[0]?.length).toBe(3);
    const at1 = hits.filter((h) => h.position === 1);
    expect(at1.some((h) => h.patternId === AFM_PATTERN_ID.annotationOpen)).toBe(true);
  });

  it("emits no hits for plain ASCII text", () => {
    expect(collectHits(ac, "hello world")).toEqual([]);
  });

  it("emits no hits for plain Japanese without sentinels", () => {
    expect(collectHits(ac, "今日はいい天気ですね。")).toEqual([]);
  });

  it("recognises the iteration mark 〳〵 as a single 2-char match", () => {
    const hits = collectHits(ac, "ますます〳〵");
    expect(hits).toContainEqual({
      position: 4,
      patternId: AFM_PATTERN_ID.iterationMark,
      length: 2,
    });
  });
});

describe("AhoCorasick.screen — fast yes/no", () => {
  const ac = getAfmSentinelMatcher();

  it("returns true on the first sentinel and short-circuits", () => {
    expect(ac.screen("｜")).toBe(true);
    expect(ac.screen("plain prefix ｜漢字《かんじ》 suffix")).toBe(true);
  });

  it("returns false when no sentinel is present", () => {
    expect(ac.screen("")).toBe(false);
    expect(ac.screen("hello")).toBe(false);
    expect(ac.screen("今日もいい天気でした。")).toBe(false);
  });
});

describe("AhoCorasick — invariants (property-based)", () => {
  const ac = AhoCorasick.fromPatterns(["he", "she", "his", "hers"]);
  const knownPatterns = ["he", "she", "his", "hers"] as const;

  it("every emitted hit's text slice matches the recorded pattern", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        ac.match(s, (h) => {
          expect(s.slice(h.position, h.position + h.length)).toBe(knownPatterns[h.patternId]);
        });
      }),
    );
  });

  it("screen() is true iff at least one pattern occurs", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const naive = knownPatterns.some((p) => s.includes(p));
        expect(ac.screen(s)).toBe(naive);
      }),
    );
  });

  it("emits at least one hit at every distinct occurrence position", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const expectedStartPositions = new Set<number>();
        for (let pid = 0; pid < knownPatterns.length; pid++) {
          const p = knownPatterns[pid];
          if (p === undefined) {
            continue;
          }
          let from = 0;
          while (from <= s.length - p.length) {
            const at = s.indexOf(p, from);
            if (at === -1) {
              break;
            }
            expectedStartPositions.add(at * 1000 + pid);
            from = at + 1;
          }
        }
        const seen = new Set<number>();
        ac.match(s, (h) => {
          seen.add(h.position * 1000 + h.patternId);
        });
        for (const want of expectedStartPositions) {
          expect(seen.has(want)).toBe(true);
        }
      }),
    );
  });
});

describe("AhoCorasick — duplicate / overlapping accepting states", () => {
  it("keeps the existing accepting entry when a duplicate pattern is registered", () => {
    // Both "abc" patterns end at the same state. The second registration
    // observes prior !== undefined and prior.length < pattern.length is
    // false (3 < 3), so the entry is preserved. Exercises the right-
    // hand side of the OR in the build phase's accepting-state assignment.
    const ac = AhoCorasick.fromPatterns(["abc", "abc"]);
    expect(ac.patternCount).toBe(2);
    let hitCount = 0;
    ac.match("abcabc", () => {
      hitCount++;
    });
    // Two text occurrences, but the matcher only stores one accepting
    // entry per state, so we get two hits with the same patternId.
    expect(hitCount).toBe(2);
  });
});

describe("AhoCorasick — build-time fail-link walk", () => {
  it("computes fail links by walking the fail chain across multiple levels", () => {
    // Patterns ["ab", "babc"] force the BFS that builds fail links to
    // walk *up* the chain when computing fail[c]. From parent state
    // bab, the fail (=ab) doesn't accept c, then fail-of-ab (=b)
    // doesn't accept c either, so the walk ends at root. This
    // exercises the inner `state = fail[state]` line in `fromPatterns`.
    const ac = AhoCorasick.fromPatterns(["ab", "babc"]);
    expect(ac.patternCount).toBe(2);
    // Sanity: matches are correct on a string that contains both.
    const hits: { patternId: number; position: number; length: number }[] = [];
    ac.match("ababc", (h) => {
      hits.push({ patternId: h.patternId, position: h.position, length: h.length });
    });
    // "ab" at 0, "ab" at 2, "babc" at 1
    expect(hits.find((h) => h.patternId === 0 && h.position === 0)).toBeDefined();
    expect(hits.find((h) => h.patternId === 0 && h.position === 2)).toBeDefined();
    expect(hits.find((h) => h.patternId === 1 && h.position === 1)).toBeDefined();
  });
});

describe("AhoCorasick — runtime inner-while transition coverage", () => {
  const ac = getAfmSentinelMatcher();

  it("screen traverses non-root → non-root via gotoTable transition (intermediate state with no output)", () => {
    // ※ is *not* a pattern by itself, but it is the prefix of ※［＃.
    // For text "※［" the matcher enters state(※), the next char ［
    // takes the inner while-loop transition to state(※［), which has
    // no output, so the loop continues without returning true. This
    // exercises the inner `state = next; break` branch in screen.
    expect(ac.screen("※［")).toBe(false);
  });

  it("match traverses non-root transitions for prefix-only paths without emitting", () => {
    let count = 0;
    ac.match("※［", () => {
      count++;
    });
    expect(count).toBe(0);
  });
});

describe("getAfmSentinelMatcher", () => {
  it("returns the same instance on repeated calls (lazy singleton)", () => {
    const a = getAfmSentinelMatcher();
    const b = getAfmSentinelMatcher();
    expect(a).toBe(b);
  });

  it("includes all afm sentinel pattern ids enumerated", () => {
    const ac = getAfmSentinelMatcher();
    expect(ac.patternCount).toBe(AFM_SENTINEL_PATTERNS.length);
  });
});
