import { bench, describe } from "vitest";
import { hash64 } from "./hash";
import { BloomFilter, LRUMap } from "./lru";

describe("LRUMap — set/get throughput", () => {
  bench("set 1000 unique keys (no eviction)", () => {
    const lru = new LRUMap<string, number>(1024);
    for (let i = 0; i < 1000; i++) {
      lru.set(`k${i}`, i);
    }
  });

  bench("set 1000 keys with 50% eviction (capacity=512)", () => {
    const lru = new LRUMap<string, number>(512);
    for (let i = 0; i < 1000; i++) {
      lru.set(`k${i}`, i);
    }
  });

  const populated = new LRUMap<string, number>(1024);
  for (let i = 0; i < 1024; i++) {
    populated.set(`k${i}`, i);
  }

  bench("get 1000 random hits (warm cache)", () => {
    for (let i = 0; i < 1000; i++) {
      populated.get(`k${i & 1023}`);
    }
  });

  bench("get 1000 random misses (cold lookup)", () => {
    for (let i = 0; i < 1000; i++) {
      populated.get(`miss-${i}`);
    }
  });

  bench("peek 1000 random hits (no MRU bump)", () => {
    for (let i = 0; i < 1000; i++) {
      populated.peek(`k${i & 1023}`);
    }
  });
});

describe("BloomFilter — add/has throughput", () => {
  const bf = new BloomFilter({ expectedItems: 4096, falsePositiveRate: 0.01 });
  for (let i = 0; i < 4096; i++) {
    bf.add(BigInt(i));
  }

  bench("add 1000 bigint keys", () => {
    const sink = new BloomFilter({ expectedItems: 4096 });
    for (let i = 0; i < 1000; i++) {
      sink.add(BigInt(i));
    }
  });

  bench("has 1000 hits (member set)", () => {
    for (let i = 0; i < 1000; i++) {
      bf.has(BigInt(i & 4095));
    }
  });

  bench("has 1000 random non-members (mostly negative)", () => {
    for (let i = 0; i < 1000; i++) {
      bf.has(hash64(`miss-${i}`));
    }
  });
});
