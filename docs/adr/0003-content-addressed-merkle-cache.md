# 0003. Content-addressed Merkle cache

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: caching, performance, IR

## Context

Obsidian's markdown post-processor is invoked once per block on
every render, including re-renders triggered by tab switches or
trivial state changes. For a 1000-block document, that's 1000
calls — most of them with input identical to the previous call.

Re-running the afm pipeline on each call is wasteful. We need a
cache keyed by content (not by position or by mutable handle), so
identical inputs share one render result.

## Decision

Use a **content-addressed cache**:

- **Block-level**: `hash64(blockSource)` is the key; cached value is
  a `DocumentFragment`. Implemented with `LRUMap<bigint, ...>` from
  `src/foundations/lru.ts`. Used by the inline post-processor.
- **File-level**: `hash64(fullDocumentSource)` is the key; cached
  value is the rendered fragment plus a `Map<sourceLine, Element[]>`
  index. Used by the document-mode adapter (Pillar 6).
- **IR subtree hashing**: every IR node has a stable `hash64` via
  `src/ir/hash.ts`. The hash folds child hashes Merkle-style, so
  structurally-equal subtrees share a hash and can be diffed
  cheaply for differential rendering in the future.

The cache is **bounded** (256 block-level entries, 32 file-level)
and uses LRU eviction. A `BloomFilter` sits in front of each cache
as a constant-time negative lookup so cold paths skip the Map
probe entirely.

We deliberately **do not** use a persistent (purely-functional)
data structure. JS Map is already O(1) and a doubly-linked list
gives O(1) MRU bumping; the cost of immutable structural sharing
(HAMT, etc.) outweighs the benefit at our cache size.

## Consequences

Easier:
- **Re-render is free** when content is unchanged. A user switching
  tabs back and forth pays nothing for already-rendered blocks.
- **Hash composability**: subtree hashes mean we can later add
  "render only changed blocks" without changing the cache shape.

Harder:
- **Hash collisions** are a theoretical concern at 64 bits. For our
  cache size (~1000 entries), birthday-collision probability is
  10⁻¹⁴, which is acceptable. We use two independent cyrb64 walks
  (different seeds) for the BloomFilter so it has no per-instance
  bias even when keys collide.
- **Memory**: a 256-entry block cache holds ~256 DocumentFragments;
  a typical fragment is small (<1 KiB), so peak memory is well
  under a megabyte.

## References

- `src/foundations/hash.ts` — cyrb64 implementation.
- `src/ir/hash.ts` — Merkle subtree hashing.
- `src/foundations/lru.ts` — LRUMap + BloomFilter.
- `src/adapters/inline-postprocessor.ts` — block-level cache use.
- `src/adapters/document-processor.ts` — file-level cache use.
