import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { combineHashes, hash64 } from "./hash";

describe("hash64", () => {
  it("is deterministic for the empty string", () => {
    expect(hash64("")).toBe(hash64(""));
  });

  it("returns a bigint within the 64-bit range", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const h = hash64(s);
        expect(h).toBeGreaterThanOrEqual(0n);
        expect(h).toBeLessThan(1n << 64n);
      }),
    );
  });

  it("agrees on equal inputs and disagrees on unequal inputs (with overwhelming probability)", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        if (a === b) {
          expect(hash64(a)).toBe(hash64(b));
        } else {
          // 64-bit collision rate is negligible; treat any collision in
          // tested space as a regression.
          expect(hash64(a)).not.toBe(hash64(b));
        }
      }),
    );
  });

  it("respects the seed parameter — different seeds yield different hashes", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), (s) => {
        expect(hash64(s, 0)).not.toBe(hash64(s, 1));
      }),
    );
  });

  it("is sensitive to input order", () => {
    expect(hash64("abc")).not.toBe(hash64("cba"));
  });

  it("handles multi-byte / non-BMP code units", () => {
    // Surrogate pairs should change the hash compared to plain ASCII.
    expect(hash64("漢字")).not.toBe(hash64("ab"));
    expect(hash64("｜base《reading》")).not.toBe(hash64("base reading"));
  });
});

describe("combineHashes", () => {
  it("is deterministic", () => {
    const a = 0x1234_5678_9abc_def0n;
    const b = 0x0fed_cba9_8765_4321n;
    expect(combineHashes(a, b)).toBe(combineHashes(a, b));
  });

  it("is non-commutative — order matters for Merkle identity", () => {
    const a = 0x1234_5678_9abc_def0n;
    const b = 0x0fed_cba9_8765_4321n;
    expect(combineHashes(a, b)).not.toBe(combineHashes(b, a));
  });

  it("avoids trivial collisions for distinct hash pairs", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
        fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
        fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
        fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
        (a, b, c, d) => {
          if (a === c && b === d) {
            return;
          }
          expect(combineHashes(a, b)).not.toBe(combineHashes(c, d));
        },
      ),
    );
  });
});
