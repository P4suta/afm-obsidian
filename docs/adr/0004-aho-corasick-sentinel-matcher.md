# 0004. Aho-Corasick sentinel matcher

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: performance, algorithms

## Context

The inline post-processor scans every text node in every block of
every Obsidian preview render. For a 1000-block document with 5
text nodes per block, that's 5000 scans. Each scan needs to answer:
"does this text contain any afm sentinel?" so we can skip the
expensive parse path for negative cases (the common case in regular
notes).

The naive screen is `/[｜《》［＃］〔〕※〳〵「」]/.test(text)`. This works
but pays per-call regex JIT and creates short-lived state. For a
4 KiB clean-prose text node, ~30 µs per call; multiplied by 5000
nodes that's 150 ms per render — unacceptable.

## Decision

Build an **Aho-Corasick** automaton from the afm sentinel pattern
set once at module load, then call `match(text, callback)` to
enumerate hits in O(|text|) with O(1) per character and zero
allocation per call.

The afm pattern set is small but has multi-char tokens (`［＃`,
`※［＃`, `〳〵`, `《《`, `》》`) and overlapping prefixes (`［＃` is a
suffix of `※［＃`). Aho-Corasick handles overlaps natively via
suffix-fail closures, eliminating the regex's backtracking cost.

The implementation lives in `src/foundations/aho-corasick.ts` with
two operations:

- `screen(text): boolean` — fast yes/no, short-circuits on first hit.
- `match(text, callback)` — enumerates all hits with `(position, patternId, length)`.

Both share the same goto / fail tables; the only difference is
whether output collection terminates the scan.

## Consequences

Easier:
- **Constant-factor performance**: 4 KiB clean prose screens in
  ~25 µs (33,000 ops/sec); sparse afm in ~14 µs (~73,000 ops/sec);
  dense afm short-circuits in microseconds. See `bench/baselines/
  aho-corasick.json` for current numbers.
- **Reusable for live-preview dispatch**: the same matcher tells
  the Lezer inline parsers which sentinel they're looking at, so
  the dispatch is one scan, not N regex tries.

Harder:
- **Implementation surface**: ~250 LOC of trie / BFS / suffix-fail
  closure. The runtime path is small; the build path is the bulk.
  100% C1 branch coverage in `aho-corasick.test.ts` keeps it honest.
- **Pattern set is fixed at module load**: adding a new sentinel
  needs a bump in the source (and a bench baseline refresh). For a
  spec-pinned grammar like afm's, this is fine.

## Alternatives considered

- **Per-pattern regex slash-or-alternation**: ruled out (per-call
  state, no shared work across patterns).
- **Hand-rolled state machine**: equivalent to AC for our pattern
  set but harder to extend; AC is the textbook fit.
- **Bloom filter only** (negative-only screen): doesn't tell which
  sentinel was hit, so the post-processor would need a second
  scan; AC fuses both.

## References

- Aho & Corasick (1975), "Efficient string matching: an aid to
  bibliographic search", CACM 18(6).
- `src/foundations/aho-corasick.ts` — implementation.
- `src/foundations/aho-corasick.bench.ts` — performance baselines.
