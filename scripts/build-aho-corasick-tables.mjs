#!/usr/bin/env node
// scripts/build-aho-corasick-tables.mjs — placeholder for future
// build-time Aho-Corasick table precomputation.
//
// The runtime AC matcher (`src/foundations/aho-corasick.ts`) builds
// its tables lazily on first use; that's already fast enough that
// we don't need a precompiled version. This file exists as a hook
// for a future optimisation: if profiling shows the lazy build is
// hot in mobile cold-start scenarios, pre-generate the tables here
// and emit `src/foundations/aho-corasick-tables.generated.ts`.
//
// Today it just prints a no-op message so `just build` can include
// it without breaking.

import { stdout } from "node:process";

stdout.write("build-aho-corasick-tables: no-op (lazy runtime build is sufficient).\n");
