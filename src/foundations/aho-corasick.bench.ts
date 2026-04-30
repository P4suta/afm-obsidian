import { bench, describe } from "vitest";
import { AhoCorasick, getAfmSentinelMatcher } from "./aho-corasick";

// Synthetic but realistic inputs for the screening workload.
// `cleanProse` mimics a paragraph in a regular Obsidian note (no
// sentinels — should fast-fail). `denseAfm` mimics a passage with
// frequent ruby. `sparseAfm` is the common authoring case: long
// prose with a few sentinels per paragraph.

const ASCII_ALPHA = "the quick brown fox jumps over the lazy dog ";
const JP_PROSE = "今日もいい天気ですね。窓の外には桜が咲いています。";

function repeat(seed: string, length: number): string {
  let out = "";
  while (out.length < length) {
    out += seed;
  }
  return out.slice(0, length);
}

const cleanProse = repeat(ASCII_ALPHA + JP_PROSE, 4096);
const denseAfm = repeat("｜漢字《かんじ》です《《重要》》。", 4096);
const sparseAfm = `${repeat(ASCII_ALPHA, 2048)}｜漢字《かんじ》${repeat(JP_PROSE, 1024)}［＃改ページ］`;

describe("AhoCorasick — afm sentinel scan throughput", () => {
  const matcher = getAfmSentinelMatcher();

  bench("screen: 4 KiB clean prose (no sentinels)", () => {
    matcher.screen(cleanProse);
  });

  bench("screen: 4 KiB dense afm (sentinels everywhere)", () => {
    matcher.screen(denseAfm);
  });

  bench("screen: 4 KiB sparse afm (typical authoring)", () => {
    matcher.screen(sparseAfm);
  });

  bench("match: 4 KiB sparse afm — full hit enumeration", () => {
    matcher.match(sparseAfm, () => {
      /* count without allocation */
    });
  });
});

describe("AhoCorasick — build cost (one-shot)", () => {
  const patterns = ["he", "she", "his", "hers"];
  bench("build matcher from 4 short patterns", () => {
    AhoCorasick.fromPatterns(patterns);
  });

  const afmPatterns = ["｜", "《《", "《", "》》", "》", "※［＃", "［＃", "］", "〔", "〕", "〳〵"];
  bench("build matcher from afm sentinel set (11 patterns, fresh build)", () => {
    AhoCorasick.fromPatterns(afmPatterns);
  });
});
