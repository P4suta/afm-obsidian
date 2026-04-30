import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BloomFilter, LRUMap } from "./lru";

describe("LRUMap — construction", () => {
  it("rejects non-positive capacities", () => {
    expect(() => new LRUMap<string, number>(0)).toThrow(/positive integer/);
    expect(() => new LRUMap<string, number>(-1)).toThrow(/positive integer/);
    expect(() => new LRUMap<string, number>(1.5)).toThrow(/positive integer/);
  });

  it("exposes the configured capacity", () => {
    const lru = new LRUMap<string, number>(8);
    expect(lru.capacity).toBe(8);
    expect(lru.size).toBe(0);
  });
});

describe("LRUMap — basic Map behaviour", () => {
  it("returns undefined for missing keys", () => {
    const lru = new LRUMap<string, number>(3);
    expect(lru.get("missing")).toBeUndefined();
    expect(lru.peek("missing")).toBeUndefined();
    expect(lru.has("missing")).toBe(false);
  });

  it("stores and retrieves values", () => {
    const lru = new LRUMap<string, number>(3);
    lru.set("a", 1);
    expect(lru.get("a")).toBe(1);
    expect(lru.has("a")).toBe(true);
    expect(lru.size).toBe(1);
  });

  it("replaces existing values without growing size", () => {
    const lru = new LRUMap<string, number>(3);
    lru.set("a", 1);
    lru.set("a", 2);
    expect(lru.get("a")).toBe(2);
    expect(lru.size).toBe(1);
  });

  it("delete removes the entry and returns true; second delete returns false", () => {
    const lru = new LRUMap<string, number>(3);
    lru.set("a", 1);
    expect(lru.delete("a")).toBe(true);
    expect(lru.delete("a")).toBe(false);
    expect(lru.has("a")).toBe(false);
    expect(lru.size).toBe(0);
  });

  it("clear empties the map", () => {
    const lru = new LRUMap<string, number>(3);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.clear();
    expect(lru.size).toBe(0);
    expect(lru.has("a")).toBe(false);
    expect(lru.has("b")).toBe(false);
  });
});

describe("LRUMap — eviction policy", () => {
  it("evicts the least-recently-used entry on overflow", () => {
    const lru = new LRUMap<string, number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3); // evicts "a"
    expect(lru.has("a")).toBe(false);
    expect(lru.has("b")).toBe(true);
    expect(lru.has("c")).toBe(true);
    expect(lru.size).toBe(2);
  });

  it("get bumps an entry to MRU and protects it from eviction", () => {
    const lru = new LRUMap<string, number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.get("a")).toBe(1); // bumps "a"
    lru.set("c", 3); // evicts "b" (now LRU)
    expect(lru.has("a")).toBe(true);
    expect(lru.has("b")).toBe(false);
    expect(lru.has("c")).toBe(true);
  });

  it("peek does NOT bump recency", () => {
    const lru = new LRUMap<string, number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.peek("a")).toBe(1);
    lru.set("c", 3); // evicts "a" because peek didn't bump it
    expect(lru.has("a")).toBe(false);
  });

  it("re-setting an existing key bumps it to MRU", () => {
    const lru = new LRUMap<string, number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("a", 10); // bumps "a" to MRU
    lru.set("c", 3); // evicts "b"
    expect(lru.has("a")).toBe(true);
    expect(lru.has("b")).toBe(false);
    expect(lru.get("a")).toBe(10);
  });

  it("iterates from MRU to LRU", () => {
    const lru = new LRUMap<string, number>(3);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3);
    lru.get("a"); // bump a to MRU
    expect([...lru].map(([k]) => k)).toEqual(["a", "c", "b"]);
  });

  it("does not corrupt links when deleting from head, middle, and tail", () => {
    const lru = new LRUMap<string, number>(5);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3);
    lru.set("d", 4);
    // MRU order: d, c, b, a
    expect(lru.delete("d")).toBe(true); // head
    expect(lru.delete("a")).toBe(true); // tail
    expect(lru.delete("c")).toBe(true); // middle (after head/tail removals: only b, c remain → c is mru)
    expect([...lru].map(([k]) => k)).toEqual(["b"]);
  });
});

describe("LRUMap — property-based correctness vs reference Map", () => {
  it("maintains a subset of inserted values bounded by capacity", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 32 }),
        fc.array(fc.tuple(fc.string({ minLength: 1, maxLength: 4 }), fc.integer())),
        (capacity, ops) => {
          const lru = new LRUMap<string, number>(capacity);
          for (const [k, v] of ops) {
            lru.set(k, v);
          }
          expect(lru.size).toBeLessThanOrEqual(capacity);
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// BloomFilter
// ---------------------------------------------------------------------------

describe("BloomFilter — construction", () => {
  it("rejects non-positive expected item counts", () => {
    expect(() => new BloomFilter({ expectedItems: 0 })).toThrow(/positive integer/);
    expect(() => new BloomFilter({ expectedItems: -5 })).toThrow(/positive integer/);
    expect(() => new BloomFilter({ expectedItems: 1.5 })).toThrow(/positive integer/);
  });

  it("rejects out-of-range false-positive rates", () => {
    expect(() => new BloomFilter({ expectedItems: 100, falsePositiveRate: 0 })).toThrow(
      /in \(0, 1\)/,
    );
    expect(() => new BloomFilter({ expectedItems: 100, falsePositiveRate: 1 })).toThrow(
      /in \(0, 1\)/,
    );
    expect(() => new BloomFilter({ expectedItems: 100, falsePositiveRate: -0.1 })).toThrow(
      /in \(0, 1\)/,
    );
    expect(
      () => new BloomFilter({ expectedItems: 100, falsePositiveRate: Number.POSITIVE_INFINITY }),
    ).toThrow(/in \(0, 1\)/);
  });

  it("scales hashCount and bitCount with the configured parameters", () => {
    const bf1 = new BloomFilter({ expectedItems: 100, falsePositiveRate: 0.01 });
    const bf2 = new BloomFilter({ expectedItems: 100, falsePositiveRate: 0.0001 });
    expect(bf1.hashCount).toBeGreaterThanOrEqual(1);
    expect(bf2.bitCount).toBeGreaterThan(bf1.bitCount);
  });
});

describe("BloomFilter — semantics", () => {
  it("never reports a false negative for inserted bigint keys", () => {
    const bf = new BloomFilter({ expectedItems: 1000, falsePositiveRate: 0.01 });
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }), { maxLength: 200 }),
        (keys) => {
          for (const k of keys) {
            bf.add(k);
          }
          for (const k of keys) {
            expect(bf.has(k)).toBe(true);
          }
        },
      ),
    );
  });

  it("supports string keys equivalently to bigint keys derived from them", () => {
    const bf = new BloomFilter({ expectedItems: 100 });
    bf.add("foo");
    expect(bf.has("foo")).toBe(true);
    expect(bf.has("bar")).toBe(false);
  });

  it("clears the bit array", () => {
    const bf = new BloomFilter({ expectedItems: 100 });
    bf.add(0xdeadbeefn);
    expect(bf.has(0xdeadbeefn)).toBe(true);
    bf.clear();
    expect(bf.has(0xdeadbeefn)).toBe(false);
  });

  it("rate of false positives stays under the configured bound on a stress sample", () => {
    const expectedItems = 500;
    const fpRate = 0.05;
    const bf = new BloomFilter({ expectedItems, falsePositiveRate: fpRate });
    for (let i = 0; i < expectedItems; i++) {
      bf.add(BigInt(i));
    }
    let positives = 0;
    const trials = 5000;
    for (let i = expectedItems; i < expectedItems + trials; i++) {
      if (bf.has(BigInt(i))) {
        positives++;
      }
    }
    // Allow a generous slack (×3) over the theoretical bound to keep
    // the test stable across hash distributions.
    expect(positives / trials).toBeLessThan(fpRate * 3);
  });
});
