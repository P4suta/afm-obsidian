#!/usr/bin/env node
// scripts/sync-wasm.mjs — copy `afm.wasm` from the sibling afm
// repo's wasm-pack output into the plugin root.
//
// Reads `AFM_REPO` from the environment (default `../afm`). Looks
// for `crates/afm-wasm/pkg/afm_wasm_bg.wasm` under that path and
// copies it to `./afm.wasm`. Exits 0 when copy succeeded, 1 with a
// helpful message when the source isn't present (Stage 0 of the
// plan hasn't been done yet, etc.).

import { copyFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { env, exit, stderr, stdout } from "node:process";

const AFM_REPO = resolve(env.AFM_REPO ?? "../afm");
const SRC = resolve(AFM_REPO, "crates/afm-wasm/pkg/afm_wasm_bg.wasm");
const DST = resolve("afm.wasm");

if (!existsSync(SRC)) {
  stderr.write(`sync-wasm: source not found: ${SRC}\n`);
  stderr.write(
    `  hint: run \`just wasm\` first (or set AFM_REPO if afm/ is at a non-default path).\n`,
  );
  exit(1);
}

copyFileSync(SRC, DST);
const size = statSync(DST).size;
stdout.write(`sync-wasm: copied ${SRC} -> ${DST} (${size} bytes)\n`);
