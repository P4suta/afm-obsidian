// O(1) LRU map and a Bloom filter for fast negative cache lookups.
//
// LRUMap is the workhorse for the file-level and block-level caches
// described in plan Pillar 2. The doubly-linked-list keeps the MRU
// at `head` and the LRU at `tail`; eviction is a tail unlink. The
// pointer table is a `Map<K, Node<K, V>>` for O(1) lookup.
//
// BloomFilter sits in front of the LRU as a constant-time negative
// cache: "is this hash key definitely NOT in the LRU?" allows the
// inline post-processor to skip the Map probe entirely for the
// majority of text nodes that have never been seen.

interface Node<K, V> {
  key: K;
  value: V;
  prev: Node<K, V> | null;
  next: Node<K, V> | null;
}

export class LRUMap<K, V> implements Iterable<readonly [K, V]> {
  readonly #capacity: number;
  readonly #table: Map<K, Node<K, V>>;
  #head: Node<K, V> | null = null;
  #tail: Node<K, V> | null = null;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`LRUMap capacity must be a positive integer; got ${capacity}`);
    }
    this.#capacity = capacity;
    this.#table = new Map();
  }

  get capacity(): number {
    return this.#capacity;
  }

  get size(): number {
    return this.#table.size;
  }

  has(key: K): boolean {
    return this.#table.has(key);
  }

  /** Look up without bumping recency. Useful for read-only inspection. */
  peek(key: K): V | undefined {
    return this.#table.get(key)?.value;
  }

  /** Look up and bump to MRU. */
  get(key: K): V | undefined {
    const node = this.#table.get(key);
    if (node === undefined) {
      return undefined;
    }
    this.#bumpToHead(node);
    return node.value;
  }

  set(key: K, value: V): void {
    const existing = this.#table.get(key);
    if (existing !== undefined) {
      existing.value = value;
      this.#bumpToHead(existing);
      return;
    }
    const node: Node<K, V> = { key, value, prev: null, next: null };
    this.#linkAtHead(node);
    this.#table.set(key, node);
    if (this.#table.size > this.#capacity) {
      this.#evictLRU();
    }
  }

  delete(key: K): boolean {
    const node = this.#table.get(key);
    if (node === undefined) {
      return false;
    }
    this.#unlink(node);
    this.#table.delete(key);
    return true;
  }

  clear(): void {
    this.#table.clear();
    this.#head = null;
    this.#tail = null;
  }

  /** MRU-to-LRU iteration order, matching JS Map's insertion-order convention but recency-driven. */
  *[Symbol.iterator](): Iterator<readonly [K, V]> {
    let cursor = this.#head;
    while (cursor !== null) {
      yield [cursor.key, cursor.value] as const;
      cursor = cursor.next;
    }
  }

  #linkAtHead(node: Node<K, V>): void {
    node.prev = null;
    node.next = this.#head;
    if (this.#head !== null) {
      this.#head.prev = node;
    }
    this.#head = node;
    if (this.#tail === null) {
      this.#tail = node;
    }
  }

  #unlink(node: Node<K, V>): void {
    if (node.prev !== null) {
      node.prev.next = node.next;
    } else {
      this.#head = node.next;
    }
    if (node.next !== null) {
      node.next.prev = node.prev;
    } else {
      this.#tail = node.prev;
    }
    node.prev = null;
    node.next = null;
  }

  #bumpToHead(node: Node<K, V>): void {
    if (node === this.#head) {
      return;
    }
    this.#unlink(node);
    this.#linkAtHead(node);
  }

  #evictLRU(): void {
    const victim = this.#tail;
    // tail is non-null whenever size > 0; the caller (`set`) only
    // invokes this branch on capacity overflow, which implies
    // table.size > capacity ≥ 1. The guard is for invariant-violation
    // belt-and-braces only.
    /* istanbul ignore if -- @preserve */
    if (victim === null) {
      return;
    }
    this.#unlink(victim);
    this.#table.delete(victim.key);
  }
}

// ---------------------------------------------------------------------------
// BloomFilter
// ---------------------------------------------------------------------------

import { hash64 } from "./hash";

const BITS_PER_WORD = 32;
const LN2 = Math.LN2;
const LN2_SQ = Math.LN2 * Math.LN2;

export interface BloomFilterParams {
  readonly expectedItems: number;
  readonly falsePositiveRate?: number;
}

/**
 * Counting-free Bloom filter for `bigint` keys (the cache hash type).
 * `add` is one-way; `has` may have false positives bounded by the
 * configured rate but no false negatives.
 *
 * Parameters follow the textbook formulae (Bloom 1970):
 *   m = -(n · ln p) / (ln 2)²       bits
 *   k = (m / n) · ln 2              hash functions
 * We use two independent 64-bit cyrb64 evaluations seeded with `i`
 * and `i+1`, then derive the k bit indices via Kirsch-Mitzenmacher
 * double-hashing (PODS '06) — fewer underlying hash calls without
 * harming the false-positive rate.
 */
export class BloomFilter {
  readonly #bits: Uint32Array;
  readonly #bitCount: number;
  readonly #hashCount: number;

  constructor({ expectedItems, falsePositiveRate = 0.01 }: BloomFilterParams) {
    if (!Number.isInteger(expectedItems) || expectedItems <= 0) {
      throw new RangeError(`expectedItems must be a positive integer; got ${expectedItems}`);
    }
    if (!Number.isFinite(falsePositiveRate) || falsePositiveRate <= 0 || falsePositiveRate >= 1) {
      throw new RangeError(`falsePositiveRate must be in (0, 1); got ${falsePositiveRate}`);
    }

    const m = Math.max(8, Math.ceil(-(expectedItems * Math.log(falsePositiveRate)) / LN2_SQ));
    const k = Math.max(1, Math.round((m / expectedItems) * LN2));
    const words = Math.ceil(m / BITS_PER_WORD);

    this.#bits = new Uint32Array(words);
    this.#bitCount = words * BITS_PER_WORD;
    this.#hashCount = k;
  }

  get bitCount(): number {
    return this.#bitCount;
  }

  get hashCount(): number {
    return this.#hashCount;
  }

  add(key: bigint | string): void {
    const [a, b] = this.#hashes(key);
    const bits = this.#bits;
    for (let i = 0; i < this.#hashCount; i++) {
      const idx = this.#index(a, b, i);
      const word = idx >>> 5;
      // word < bits.length is guaranteed by `idx < bitCount = words * 32`.
      // Cast bypasses noUncheckedIndexedAccess without a runtime branch.
      bits[word] = (bits[word] as number) | (1 << (idx & 31));
    }
  }

  has(key: bigint | string): boolean {
    const [a, b] = this.#hashes(key);
    const bits = this.#bits;
    for (let i = 0; i < this.#hashCount; i++) {
      const idx = this.#index(a, b, i);
      const word = bits[idx >>> 5] as number;
      if ((word & (1 << (idx & 31))) === 0) {
        return false;
      }
    }
    return true;
  }

  clear(): void {
    this.#bits.fill(0);
  }

  #hashes(key: bigint | string): [number, number] {
    const stringKey = typeof key === "bigint" ? key.toString(16) : key;
    const h64a = hash64(stringKey, 0);
    const h64b = hash64(stringKey, 1);
    const a = Number(h64a & 0xffffffffn);
    const b = Number(h64b & 0xffffffffn);
    return [a, b];
  }

  #index(a: number, b: number, i: number): number {
    // Kirsch-Mitzenmacher: g_i(x) = h_a(x) + i · h_b(x) mod m.
    // (a + i*b) wraps to a non-negative 32-bit int via >>> 0 and is
    // taken modulo bitCount.
    const combined = (a + Math.imul(i, b)) >>> 0;
    return combined % this.#bitCount;
  }
}
