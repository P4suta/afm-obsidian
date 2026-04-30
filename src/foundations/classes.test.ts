import { describe, expect, it } from "vitest";
import { AFM_CLASSES, AFM_DATA_ATTRS, AFM_WRAPPER, ALL_AFM_CLASSES } from "./classes";

describe("AFM_CLASSES", () => {
  it("exposes exactly the 19 classes emitted by afm-markdown's HTML renderer", () => {
    // Hard-pinned to afm v0.2.6's AFM_CLASSES const. A change here
    // means an afm upstream class was added/removed and the
    // Obsidian-side stylesheet (and renderer) must follow.
    expect(ALL_AFM_CLASSES).toHaveLength(19);
  });

  it("has every class name lowercase and prefixed with afm-", () => {
    for (const cls of ALL_AFM_CLASSES) {
      expect(cls.startsWith("afm-")).toBe(true);
      expect(cls).toBe(cls.toLowerCase());
    }
  });

  it("has no duplicates", () => {
    expect(new Set(ALL_AFM_CLASSES).size).toBe(ALL_AFM_CLASSES.length);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(ALL_AFM_CLASSES)).toBe(true);
  });
});

describe("AFM_WRAPPER", () => {
  it("provides the modifier classes for writing-mode switching", () => {
    expect(AFM_WRAPPER.modifierHorizontal).toBe("afm--horizontal");
    expect(AFM_WRAPPER.modifierVertical).toBe("afm--vertical");
  });

  it("provides container, document, and fallback wrappers", () => {
    expect(AFM_WRAPPER.container).toBe("afm");
    expect(AFM_WRAPPER.document).toBe("afm-document");
    expect(AFM_WRAPPER.fallback).toBe("afm--fallback");
  });
});

describe("AFM_DATA_ATTRS", () => {
  it("uses lowercase kebab-case data-* attribute names", () => {
    for (const attr of Object.values(AFM_DATA_ATTRS)) {
      expect(attr.startsWith("data-")).toBe(true);
      expect(attr).toBe(attr.toLowerCase());
    }
  });

  it("exposes the source-line and gaiji-mode anchors", () => {
    expect(AFM_DATA_ATTRS.sourceLine).toBe("data-afm-source-line");
    expect(AFM_DATA_ATTRS.gaijiMode).toBe("data-afm-gaiji-mode");
  });
});

describe("AFM_CLASSES exhaustiveness", () => {
  it("matches afm v0.2.6's emitted token set verbatim", () => {
    // This is the exact 19-element catalogue from AFM_CLASSES in
    //   /home/yasunobu/projects/afm/crates/afm-markdown/src/test_support.rs
    // Any divergence MUST be intentional and synced through both repos.
    const expected = [
      "afm-align-end",
      "afm-annotation",
      "afm-bouten",
      "afm-bouten-goma",
      "afm-bouten-left",
      "afm-bouten-right",
      "afm-container",
      "afm-container-align-end",
      "afm-container-indent",
      "afm-container-keigakomi",
      "afm-container-warichu",
      "afm-double-ruby",
      "afm-gaiji",
      "afm-indent",
      "afm-kaeriten",
      "afm-page-break",
      "afm-section-break",
      "afm-tcy",
      "afm-warichu",
    ].sort();
    expect([...ALL_AFM_CLASSES].sort()).toEqual(expected);
  });

  it("exposes a stable typed name for each class via AFM_CLASSES record", () => {
    // The named keys are how the renderer references classes; missing
    // a key would surface as a TS compile error, this test just
    // sanity-checks the runtime shape.
    expect(AFM_CLASSES.bouten).toBe("afm-bouten");
    expect(AFM_CLASSES.tcy).toBe("afm-tcy");
    expect(AFM_CLASSES.pageBreak).toBe("afm-page-break");
  });
});
