#!/usr/bin/env node
// scripts/check-wasm.mjs — pre-release sanity gate.
//
// Asserts:
//   * `afm.wasm` exists alongside `main.js` in the plugin root.
//   * Its size is below ADR-0001's 5 MiB cap.
//
// In CI (`AFM_WASM_REQUIRED=1`), missing or oversized wasm is fatal.
// Locally, `AFM_WASM_REQUIRED=0` downgrades the missing-file path to
// a warning so devs working purely on TS can iterate without rebuilding
// the upstream Rust crate.

import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { env, exit, stderr, stdout } from "node:process";

const PATH = resolve("afm.wasm");
const REQUIRED = env.AFM_WASM_REQUIRED !== "0";
const MAX_BYTES = 5 * 1024 * 1024; // 5 MiB per ADR-0001

if (!existsSync(PATH)) {
  const msg = `check-wasm: ${PATH} is missing.\n  hint: run \`just wasm && just sync-wasm\` to produce it.\n`;
  if (REQUIRED) {
    stderr.write(msg);
    exit(1);
  } else {
    stdout.write(`(warning) ${msg}`);
    exit(0);
  }
}

const { size } = statSync(PATH);
if (size > MAX_BYTES) {
  stderr.write(
    `check-wasm: afm.wasm is ${size} bytes; limit is ${MAX_BYTES} (ADR-0001).\n` +
      `  hint: profile the build with \`twiggy top\` and trim unused exports.\n`,
  );
  exit(1);
}

stdout.write(`check-wasm: afm.wasm OK (${size} bytes; budget ${MAX_BYTES}).\n`);
