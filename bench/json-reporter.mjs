// Custom Vitest benchmark reporter.
//
// Vitest 4 fires `onTestRunEnd(testModules)` at the end of every run
// (tests and benches alike). Each `TestModule` exposes a `children()`
// iterator yielding `TestSuite` and `TestCase` (or benchmark) nodes;
// suites recurse via their own `children()`. Benchmark stats live on
// `node.task.result.benchmark` once the run finishes.
//
// We walk the tree, collect every benchmark's stats, and write a
// stable JSON snapshot to bench/results/latest.json. The schema is
// pinned (see `SCHEMA_VERSION`) so scripts/bench-baseline.mjs can
// rely on it for regression diffs.
//
// Schema example:
//   {
//     "schema": 1,
//     "generatedAt": "2026-04-30T08:00:00.000Z",
//     "node": "v25.9.0",
//     "results": {
//       "src/foundations/aho-corasick.bench.ts": {
//         "AhoCorasick — afm sentinel scan throughput": {
//           "screen: 4 KiB clean prose (no sentinels)": {
//             "hz": 73219.91, "mean": 0.0137, "min": 0.0118, "max": 0.1163,
//             "p75": 0.0125, "p99": 0.0287, "p995": 0.0340, "p999": 0.0531,
//             "rme": 0.32, "samples": 36610
//           }
//         }
//       }
//     }
//   }

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { cwd } from "node:process";

const SCHEMA_VERSION = 1;
const DEFAULT_OUTPUT = "bench/results/latest.json";

export default class BenchJsonReporter {
  constructor(options = {}) {
    this.outputPath = options.outputPath ?? DEFAULT_OUTPUT;
  }

  /**
   * Vitest 4 reporter hook. Fires once per run with all the
   * collected `TestModule`s.
   */
  onTestRunEnd(testModules = []) {
    const results = {};
    for (const mod of testModules) {
      const filePath = relative(cwd(), mod.moduleId ?? "<unknown>");
      const fileResults = {};
      for (const child of iterChildren(mod)) {
        collectFromNode(child, fileResults, "");
      }
      if (Object.keys(fileResults).length > 0) {
        results[filePath] = fileResults;
      }
    }

    const payload = {
      schema: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      node: process.version,
      results,
    };
    const out = resolve(cwd(), this.outputPath);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`);
  }
}

function iterChildren(node) {
  const fn = node.children;
  if (typeof fn === "function") {
    return fn.call(node);
  }
  if (fn !== undefined && fn !== null && typeof fn[Symbol.iterator] === "function") {
    return fn;
  }
  return [];
}

function collectFromNode(node, fileResults, groupPath) {
  const task = node.task;
  if (task === undefined) {
    return;
  }
  const isSuite = task.type === "suite";
  const isBench = task.meta?.benchmark === true || task.type === "benchmark";

  if (isSuite) {
    const nextGroup = groupPath === "" ? task.name : `${groupPath} › ${task.name}`;
    for (const child of iterChildren(node)) {
      collectFromNode(child, fileResults, nextGroup);
    }
    return;
  }

  if (!isBench) {
    return;
  }

  const stats = task.result?.benchmark;
  if (stats === undefined) {
    return;
  }

  const groupKey = groupPath === "" ? "<top-level>" : groupPath;
  if (fileResults[groupKey] === undefined) {
    fileResults[groupKey] = {};
  }
  fileResults[groupKey][task.name] = {
    hz: round(stats.hz),
    mean: round(stats.mean),
    min: round(stats.min),
    max: round(stats.max),
    p75: round(stats.p75),
    p99: round(stats.p99),
    p995: round(stats.p995),
    p999: round(stats.p999),
    rme: round(stats.rme),
    // tinybench reports the sample-count under several names depending
    // on version. We probe the common ones so we get a non-zero value
    // regardless of which vitest version runs us.
    samples:
      (Array.isArray(stats.samples) ? stats.samples.length : 0) ||
      stats.sampleCount ||
      stats.totalRuns ||
      stats.runs ||
      0,
  };
}

function round(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return Number(value.toPrecision(6));
}
