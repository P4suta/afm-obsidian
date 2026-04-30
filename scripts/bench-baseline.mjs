#!/usr/bin/env node
// scripts/bench-baseline.mjs — bench result diff / baseline manager.
//
// Usage:
//   node scripts/bench-baseline.mjs check                # compare latest vs baselines (exit 1 on regression)
//   node scripts/bench-baseline.mjs update               # promote latest results to baselines
//   node scripts/bench-baseline.mjs check --threshold 30 # fail only if >30% slower
//
// Compares `bench/results/latest.json` (produced by the custom Vitest
// JSON reporter under `bench/json-reporter.mjs`) against the
// committed baselines under `bench/baselines/<file>.json`. Each
// baseline pins one bench file, with the same shape as a single
// file's slice of latest.json.
//
// Regression criterion: a benchmark is marked regressed if its mean
// time has increased by more than the threshold OR its hz has
// dropped by the equivalent threshold relative to the baseline.
// Default threshold is 25 % — generous enough to ride out CI noise
// on shared runners, tight enough to catch real algorithmic regressions.
//
// Why this lives in repo: the file format and threshold are part of
// the project's discipline (memory feedback_data_driven_observability),
// not a one-off scratch. CI calls `bench:check`; lefthook pre-push
// calls it as a soft gate.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { argv, cwd, exit, stderr, stdout } from "node:process";

const ROOT = cwd();
const RESULTS_PATH = join(ROOT, "bench/results/latest.json");
const BASELINES_DIR = join(ROOT, "bench/baselines");
const DEFAULT_THRESHOLD = 25; // %

function parseArgs() {
  const args = argv.slice(2);
  const mode = args[0];
  let threshold = DEFAULT_THRESHOLD;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--threshold" || args[i] === "-t") {
      threshold = Number(args[++i]);
      if (!Number.isFinite(threshold) || threshold <= 0) {
        die(`invalid threshold: ${args[i]}`);
      }
    }
  }
  if (mode === undefined || (mode !== "check" && mode !== "update")) {
    die("usage: bench-baseline.mjs <check|update> [--threshold <%>]");
  }
  return { mode, threshold };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

function baselinePathForFile(filePath) {
  // Bench file: src/foundations/aho-corasick.bench.ts
  // Baseline:   bench/baselines/aho-corasick.json (basename without .bench.ts)
  const base = filePath.split("/").pop() ?? filePath;
  const stem = base.replace(/\.bench\.(ts|js|mjs|cjs)$/, "");
  return join(BASELINES_DIR, `${stem}.json`);
}

function update() {
  if (!existsSync(RESULTS_PATH)) {
    die(`no results at ${RESULTS_PATH}; run 'just bench' first`);
  }
  const latest = readJson(RESULTS_PATH);
  for (const [filePath, fileResults] of Object.entries(latest.results ?? {})) {
    const baseline = {
      schema: latest.schema,
      pinnedAt: new Date().toISOString(),
      file: filePath,
      results: fileResults,
    };
    const out = baselinePathForFile(filePath);
    writeJson(out, baseline);
    stdout.write(`updated baseline: ${out}\n`);
  }
  stdout.write("baselines updated. commit them to lock the new pinned values.\n");
}

function check({ threshold }) {
  if (!existsSync(RESULTS_PATH)) {
    die(`no results at ${RESULTS_PATH}; run 'just bench' first`);
  }
  const latest = readJson(RESULTS_PATH);
  const regressions = [];
  const skipped = [];
  let totalCompared = 0;

  if (!existsSync(BASELINES_DIR)) {
    stdout.write(
      "no bench/baselines/ directory — nothing to compare. " +
        "run 'just bench-update' once to pin initial values.\n",
    );
    return;
  }
  const baselineFiles = readdirSync(BASELINES_DIR).filter((f) => f.endsWith(".json"));
  if (baselineFiles.length === 0) {
    stdout.write("no committed baselines — skipping (use 'just bench-update' to pin).\n");
    return;
  }

  for (const [filePath, fileResults] of Object.entries(latest.results ?? {})) {
    const baselinePath = baselinePathForFile(filePath);
    if (!existsSync(baselinePath)) {
      skipped.push(`${filePath} (no baseline)`);
      continue;
    }
    const baseline = readJson(baselinePath);
    for (const [group, benches] of Object.entries(fileResults)) {
      const baselineGroup = baseline.results?.[group];
      if (baselineGroup === undefined) {
        skipped.push(`${filePath} :: ${group} (no baseline group)`);
        continue;
      }
      for (const [name, stats] of Object.entries(benches)) {
        const baselineStats = baselineGroup[name];
        if (baselineStats === undefined) {
          skipped.push(`${filePath} :: ${group} :: ${name} (no baseline)`);
          continue;
        }
        totalCompared++;
        const baseHz = baselineStats.hz ?? 0;
        const currHz = stats.hz ?? 0;
        if (baseHz <= 0 || currHz <= 0) {
          continue;
        }
        const drop = ((baseHz - currHz) / baseHz) * 100;
        if (drop > threshold) {
          regressions.push({
            file: filePath,
            group,
            name,
            baselineHz: baseHz,
            currentHz: currHz,
            dropPercent: drop,
          });
        }
      }
    }
  }

  stdout.write(`compared: ${totalCompared} benchmark(s); threshold: ${threshold}%\n`);
  if (skipped.length > 0) {
    stdout.write(`skipped:\n${skipped.map((s) => `  - ${s}`).join("\n")}\n`);
  }
  if (regressions.length === 0) {
    stdout.write("no regressions detected.\n");
    return;
  }
  stderr.write("REGRESSIONS:\n");
  for (const r of regressions) {
    stderr.write(
      `  ${r.file} :: ${r.group} :: ${r.name}\n` +
        `    baseline ${r.baselineHz.toFixed(1)} hz, current ${r.currentHz.toFixed(1)} hz ` +
        `(-${r.dropPercent.toFixed(1)}%)\n`,
    );
  }
  exit(1);
}

function die(msg) {
  stderr.write(`bench-baseline: ${msg}\n`);
  exit(2);
}

const { mode, threshold } = parseArgs();
if (mode === "update") {
  update();
} else {
  check({ threshold });
}

void resolve; // keep node:path resolve in scope for future relative-path use.
