import { bench, describe } from "vitest";
import { combineHashes, hash64 } from "./hash";

const SHORT_PROSE = "今日もいい天気ですね";
const LONG_PROSE = (() => {
  let out = "";
  while (out.length < 4096) {
    out += "本日は晴天なり。本日は晴天なり。Let me hash this paragraph for cache keying. ";
  }
  return out.slice(0, 4096);
})();
const HUGE_PROSE = LONG_PROSE.repeat(64); // ~256 KiB

describe("hash64 — throughput", () => {
  bench("hash64: short string (~10 chars)", () => {
    hash64(SHORT_PROSE);
  });

  bench("hash64: 4 KiB block", () => {
    hash64(LONG_PROSE);
  });

  bench("hash64: 256 KiB block", () => {
    hash64(HUGE_PROSE);
  });
});

describe("combineHashes — throughput", () => {
  const a = 0x1234_5678_9abc_def0n;
  const b = 0x0fed_cba9_8765_4321n;

  bench("combineHashes: 1000 ops", () => {
    let acc = a;
    for (let i = 0; i < 1000; i++) {
      acc = combineHashes(acc, b);
    }
  });
});
