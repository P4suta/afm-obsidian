import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import BenchJsonReporter from "./bench/json-reporter.mjs";

const projectRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "happy-dom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    coverage: {
      provider: "istanbul",
      reporter: ["text", "html"],
      include: ["src/**/*.ts"],
      // Files excluded from the C1 100% gate fall into two buckets:
      //   * integration shells exercised end-to-end in the dev vault
      //     (main.ts, livepreview-extension.ts, worker host entry)
      //   * generated artefacts (aho-corasick-tables.generated.ts)
      //   * test/bench source itself
      // settings.ts is on the list temporarily until Stage 7 rewrites
      // it with full coverage; remove once that stage lands.
      exclude: [
        "src/main.ts",
        "src/settings.ts",
        "src/adapters/livepreview-extension.ts",
        "src/worker/host.ts",
        "src/foundations/aho-corasick-tables.generated.ts",
        "src/**/*.test.ts",
        "src/**/*.bench.ts",
      ],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
    },
    alias: {
      obsidian: resolve(projectRoot, "tests/__mocks__/obsidian.ts"),
    },
    // Benchmarks live next to source as `*.bench.ts`. `vitest bench`
    // discovers them via the `include` pattern below; scripts/bench.mjs
    // wraps the runner with a custom JSON reporter that writes to
    // bench/results/latest.json, where scripts/bench-baseline.mjs
    // picks it up for regression analysis.
    benchmark: {
      include: ["src/**/*.bench.ts", "tests/**/*.bench.ts"],
      reporters: ["default", new BenchJsonReporter()],
    },
  },
});
