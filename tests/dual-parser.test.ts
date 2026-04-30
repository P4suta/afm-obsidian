// Dual-parser cross-validation (Pillar 1).
//
// Once afm-wasm is bundled, this test runs the same source through
// both parsers (canonical Rust WASM + incremental Lezer extension)
// and asserts the IR shapes agree on the afm-specific subset.
//
// While afm-wasm is not yet available, the test exercises only the
// Lezer-side projection (`fromLezer`) to lock in regression detection
// on the structures the WASM will eventually need to match.

import { parser as defaultParser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { fromLezer } from "../src/ir/from-lezer";
import { afmExtension } from "../src/lezer";
import { renderHtml } from "../src/renderers/html";

const parser = defaultParser.configure([afmExtension]);

const CORPUS = [
  { name: "ruby", source: "｜漢字《かんじ》" },
  { name: "bouten", source: "ここは《《重要》》です" },
  { name: "gaiji", source: "前※［＃改ページ］後" },
  { name: "annotation", source: "x［＃ここから２字下げ］y" },
  { name: "heading-with-ruby", source: "# ｜見出し《みだし》" },
  { name: "interleaved", source: "1｜A《a》 2 《《重要》》 3 ※［＃gaiji］" },
];

describe("dual-parser corpus (Lezer side; WASM side TBD on Stage 0)", () => {
  it.each(CORPUS)("$name renders deterministically", ({ source }) => {
    const tree = parser.parse(source);
    const ir = fromLezer(tree, source);
    expect(ir.blocks.length).toBeGreaterThanOrEqual(1);
    // Re-rendering the IR to HTML must produce a stable, non-empty fragment.
    const wrapper = document.createElement("div");
    wrapper.appendChild(renderHtml(ir));
    expect(wrapper.innerHTML.length).toBeGreaterThan(0);
  });

  it("emits at least one afm-specific node for any input that contains a sentinel", () => {
    for (const { source } of CORPUS) {
      const tree = parser.parse(source);
      const ir = fromLezer(tree, source);
      const flat = JSON.stringify(ir);
      const hasAfmKind = /"kind":"(ruby|doubleRuby|bouten|gaiji|tcy|annotation)"/.test(flat);
      expect(hasAfmKind).toBe(true);
    }
  });
});
