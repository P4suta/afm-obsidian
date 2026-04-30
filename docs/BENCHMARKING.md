# Benchmarking

Performance is observed, not assumed. Every hot path in the plugin
ships with a benchmark next to its source, results are committed as
machine-readable baselines, and CI catches regressions automatically.

## Layout

```
src/
  foundations/
    aho-corasick.ts          # production code
    aho-corasick.test.ts     # correctness gate (C1 100% branches)
    aho-corasick.bench.ts    # performance bench (vitest bench)
bench/
  json-reporter.mjs          # custom Vitest reporter → bench/results/latest.json
  results/                   # gitignored; regenerated each run
    latest.json
  baselines/                 # committed; one file per bench source
    aho-corasick.json
    lru.json
    hash.json
```

The `*.bench.ts` files use Vitest's bench DSL (`describe`, `bench`),
mirroring the test layout. The custom JSON reporter writes a stable,
versioned snapshot of every bench's `hz`, `mean`, `p99`, and sample
count to `bench/results/latest.json`.

## Workflow

```sh
# Run benches, view the human-readable summary, and update latest.json.
just bench

# Compare latest.json to the committed baselines. Exits 1 if any
# benchmark is more than 25 % slower than its baseline.
just bench-check

# After an intentional improvement (or accepted slowdown), promote
# the latest results into the baselines and commit the diff.
just bench-update
git add bench/baselines && git commit -m "perf(foundations): pin new baselines"
```

CI runs `just bench-check` on every PR (see
`.github/workflows/build.yml`'s `bench` job) and uploads the bench
JSON as an artefact for inspection. Lefthook's `pre-push` hook also
calls `bench:check` as a soft gate so accidental regressions never
ride to a remote branch.

## Discipline

- **One bench file per source file**: `foo.ts` → `foo.bench.ts`. No
  catch-all "miscellaneous benches" file. If you need cross-module
  end-to-end benches, put them under `tests/bench/` with an explicit
  scope (e.g., `tests/bench/inline-pipeline.bench.ts`).
- **One baseline per bench file**: `foundations/foo.bench.ts` →
  `bench/baselines/foo.json`. Same naming convention so diffs are
  searchable.
- **Regression gate is 25 %**: tight enough to catch real algorithmic
  changes, loose enough to ride out CI scheduler noise. Configurable
  per call: `node scripts/bench-baseline.mjs check --threshold 50`.
- **No print debugging in production paths**: if you find yourself
  measuring with `console.time`, the right move is to add a bench
  file. Future you (and pull-request reviewers) get a permanent
  signal instead of one-shot anecdote.
- **Baseline updates require justification**: a baseline bump that
  worsens any number must be explained in the commit message
  (e.g., "perf(ir): accept −12 % bench: trade scan throughput for
  Lezer-tree-friendly traversal order, see ADR-0008").

## Reporter format

`bench/results/latest.json` and every baseline share the same shape
(see `bench/json-reporter.mjs` for the complete schema):

```json
{
  "schema": 1,
  "generatedAt": "2026-04-30T08:00:00.000Z",
  "node": "v25.9.0",
  "results": {
    "src/foundations/aho-corasick.bench.ts": {
      "AhoCorasick — afm sentinel scan throughput": {
        "screen: 4 KiB sparse afm (typical authoring)": {
          "hz": 73219.91,
          "mean": 0.0137,
          "p75": 0.0125,
          "p99": 0.0287,
          "p995": 0.0340,
          "p999": 0.0531,
          "rme": 0.32,
          "samples": 36610
        }
      }
    }
  }
}
```

`hz` (operations per second) is the metric of record. `mean` is in
milliseconds; `rme` is the relative margin of error (%) computed by
tinybench. Higher `hz` is better; lower `mean` is better.

## Profiling

For one-off deep dives (where `vitest bench` aggregates aren't
enough), produce a Performance Timeline JSON via Chrome DevTools
or the Node `--inspect-brk` flag, save it under `tmp/profiles/` (not
committed), and link it from a relevant ADR. The bench infra is the
home for *recurring* questions; profiles are for *episodic* ones.
