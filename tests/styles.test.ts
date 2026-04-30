// @vitest-environment node
//
// styles.css contract: every class in `AFM_CLASSES` must have at
// least one matching rule in `styles.css`. Mirror of the upstream
// Rust gate `crates/afm-markdown/tests/css_class_contract.rs`.
//
// We don't parse CSS for real — we just substring-search for `.afm-…`
// occurrences. False positives (a class name appearing in a comment)
// are acceptable because the same name appearing as an actual
// selector is statistically near-certain in our hand-written file.
//
// This file uses Node fs/path directly, so the file-level
// `@vitest-environment node` pragma above overrides the project's
// default `happy-dom` environment.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_AFM_CLASSES } from "../src/foundations/classes";

const CSS_PATH = resolve(process.cwd(), "styles.css");
const css = readFileSync(CSS_PATH, "utf8");

describe("styles.css contract", () => {
  it.each(ALL_AFM_CLASSES.map((c) => [c]))("contains a rule for %s", (cls) => {
    expect(css).toContain(`.${cls}`);
  });

  it("ships writing-mode modifier classes", () => {
    expect(css).toContain(".afm--horizontal");
    expect(css).toContain(".afm--vertical");
  });

  it("ships gaiji-fallback selectors keyed on data-afm-gaiji-mode", () => {
    expect(css).toContain('[data-afm-gaiji-mode="image"]');
    expect(css).toContain('[data-afm-gaiji-mode="description"]');
    expect(css).toContain('[data-afm-gaiji-mode="codepoint"]');
  });
});
