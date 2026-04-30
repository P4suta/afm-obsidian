import { describe, expect, it } from "vitest";
import { fromWasm, IRValidationError } from "./from-wasm";

describe("IRValidationError", () => {
  it("captures the path and detail in its message", () => {
    const err = new IRValidationError("$.foo.bar", "expected string");
    expect(err.path).toBe("$.foo.bar");
    expect(err.message).toContain("$.foo.bar");
    expect(err.message).toContain("expected string");
  });
});

describe("fromWasm — minimal valid documents", () => {
  it("accepts an empty document", () => {
    const doc = fromWasm({ blocks: [], diagnostics: [] });
    expect(doc).toEqual({ blocks: [], diagnostics: [] });
  });

  it("accepts a paragraph with text", () => {
    const doc = fromWasm({
      blocks: [
        {
          kind: "paragraph",
          children: [{ kind: "text", value: "hello" }],
        },
      ],
      diagnostics: [],
    });
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0]?.kind).toBe("paragraph");
  });
});

describe("fromWasm — block validators", () => {
  const wrap = (block: unknown) => fromWasm({ blocks: [block], diagnostics: [] });

  it("validates heading levels 1–6 (with inline children)", () => {
    for (let level = 1 as 1 | 2 | 3 | 4 | 5 | 6; level <= 6; level = (level + 1) as typeof level) {
      const doc = wrap({
        kind: "heading",
        level,
        children: [{ kind: "text", value: `h${level}` }],
      });
      expect(doc.blocks[0]?.kind).toBe("heading");
    }
  });

  it("rejects heading level 0", () => {
    expect(() => wrap({ kind: "heading", level: 0, children: [] })).toThrow(/must be 1\.\.6/);
  });

  it("rejects heading level 7", () => {
    expect(() => wrap({ kind: "heading", level: 7, children: [] })).toThrow(/must be 1\.\.6/);
  });

  it("validates blockquote", () => {
    const doc = wrap({ kind: "blockquote", children: [{ kind: "paragraph", children: [] }] });
    expect(doc.blocks[0]?.kind).toBe("blockquote");
  });

  it("validates list (ordered with start, item range)", () => {
    const doc = wrap({
      kind: "list",
      ordered: true,
      start: 5,
      items: [
        {
          children: [{ kind: "paragraph", children: [] }],
          range: { from: 1, to: 9 },
        },
      ],
    });
    expect(doc.blocks[0]).toMatchObject({ kind: "list", ordered: true, start: 5 });
  });

  it("validates list (unordered, no start)", () => {
    const doc = wrap({ kind: "list", ordered: false, items: [] });
    expect(doc.blocks[0]).toMatchObject({ kind: "list", ordered: false });
    expect("start" in (doc.blocks[0] as object)).toBe(false);
  });

  it("validates codeBlock with optional lang", () => {
    const doc = wrap({ kind: "codeBlock", value: "x", lang: "ts" });
    expect(doc.blocks[0]).toMatchObject({ kind: "codeBlock", value: "x", lang: "ts" });
  });

  it("validates codeBlock without lang", () => {
    const doc = wrap({ kind: "codeBlock", value: "x" });
    expect(doc.blocks[0]?.kind).toBe("codeBlock");
  });

  it("validates thematicBreak", () => {
    expect(wrap({ kind: "thematicBreak" }).blocks[0]?.kind).toBe("thematicBreak");
  });

  it("validates table with alignment and per-row ranges", () => {
    const doc = wrap({
      kind: "table",
      header: { cells: [[{ kind: "text", value: "h" }]], range: { from: 0, to: 4 } },
      rows: [{ cells: [[{ kind: "text", value: "a" }]], range: { from: 5, to: 10 } }],
      align: ["left"],
    });
    expect(doc.blocks[0]?.kind).toBe("table");
  });

  it("rejects unknown table align", () => {
    expect(() =>
      wrap({
        kind: "table",
        header: { cells: [] },
        rows: [],
        align: ["wide"],
      }),
    ).toThrow(/unknown table alignment/);
  });

  it("validates container with subtype + indentLevel (with nested block children)", () => {
    const doc = wrap({
      kind: "container",
      subtype: "indent",
      indentLevel: 2,
      children: [{ kind: "paragraph", children: [{ kind: "text", value: "inside" }] }],
    });
    expect(doc.blocks[0]).toMatchObject({ kind: "container", subtype: "indent", indentLevel: 2 });
  });

  it("validates container without indentLevel", () => {
    const doc = wrap({ kind: "container", subtype: "warichu", children: [] });
    expect(doc.blocks[0]?.kind).toBe("container");
  });

  it("rejects unknown container kind", () => {
    expect(() => wrap({ kind: "container", subtype: "unknown", children: [] })).toThrow(
      /unknown container kind/,
    );
  });

  it("validates pageBreak / sectionBreak", () => {
    expect(wrap({ kind: "pageBreak" }).blocks[0]?.kind).toBe("pageBreak");
    expect(wrap({ kind: "sectionBreak", subtype: "改丁" }).blocks[0]?.kind).toBe("sectionBreak");
  });

  it("rejects unknown section-break kind", () => {
    expect(() => wrap({ kind: "sectionBreak", subtype: "??" })).toThrow(/unknown section-break/);
  });

  it("rejects unknown block kind", () => {
    expect(() => wrap({ kind: "mystery" })).toThrow(/unknown block kind/);
  });
});

describe("fromWasm — inline validators", () => {
  const wrapInline = (inline: unknown) =>
    fromWasm({
      blocks: [{ kind: "paragraph", children: [inline] }],
      diagnostics: [],
    });

  it("validates text + code", () => {
    expect(wrapInline({ kind: "text", value: "x" }).blocks[0]?.kind).toBe("paragraph");
    expect(wrapInline({ kind: "code", value: "x" }).blocks[0]?.kind).toBe("paragraph");
  });

  it("validates strong / emphasis", () => {
    wrapInline({ kind: "strong", children: [{ kind: "text", value: "x" }] });
    wrapInline({ kind: "emphasis", children: [{ kind: "text", value: "x" }] });
  });

  it("validates link with optional title and inline children", () => {
    wrapInline({
      kind: "link",
      href: "#x",
      title: "t",
      children: [{ kind: "text", value: "click" }],
    });
    wrapInline({ kind: "link", href: "#x", children: [] });
  });

  it("validates lineBreak", () => {
    wrapInline({ kind: "lineBreak", hard: true });
    wrapInline({ kind: "lineBreak", hard: false });
  });

  it("validates ruby and doubleRuby", () => {
    wrapInline({
      kind: "ruby",
      base: [{ kind: "text", value: "漢" }],
      reading: "かん",
      explicit: true,
    });
    wrapInline({
      kind: "doubleRuby",
      base: [{ kind: "text", value: "漢" }],
      outer: "out",
      inner: "in",
    });
  });

  it("validates bouten with style + position", () => {
    wrapInline({
      kind: "bouten",
      children: [{ kind: "text", value: "強" }],
      style: "sesame",
      position: "right",
    });
  });

  it("rejects unknown bouten style", () => {
    expect(() =>
      wrapInline({
        kind: "bouten",
        children: [],
        style: "fancy",
        position: "right",
      }),
    ).toThrow(/unknown bouten style/);
  });

  it("rejects unknown bouten position", () => {
    expect(() =>
      wrapInline({
        kind: "bouten",
        children: [],
        style: "sesame",
        position: "tilted",
      }),
    ).toThrow(/unknown bouten position/);
  });

  it("validates gaiji with various optional combinations", () => {
    wrapInline({ kind: "gaiji" });
    wrapInline({
      kind: "gaiji",
      codepoint: "U+1234",
      description: "魚＋花",
      fallbackText: "[魚花]",
    });
  });

  it("validates tcy + annotation", () => {
    wrapInline({ kind: "tcy", text: "21" });
    wrapInline({ kind: "annotation", payload: "ここから２字下げ", resolved: "indent 2" });
    wrapInline({ kind: "annotation", payload: "raw" });
  });

  it("rejects unknown inline kind", () => {
    expect(() => wrapInline({ kind: "mystery" })).toThrow(/unknown inline kind/);
  });
});

describe("fromWasm — diagnostic validators", () => {
  it("accepts info / warn / error levels", () => {
    for (const level of ["info", "warn", "error"] as const) {
      const doc = fromWasm({ blocks: [], diagnostics: [{ level, message: "m" }] });
      expect(doc.diagnostics[0]?.level).toBe(level);
    }
  });

  it("rejects unknown level", () => {
    expect(() => fromWasm({ blocks: [], diagnostics: [{ level: "fatal", message: "x" }] })).toThrow(
      /unknown level/,
    );
  });

  it("propagates code and range when present", () => {
    const doc = fromWasm({
      blocks: [],
      diagnostics: [{ level: "warn", message: "m", code: "X1", range: { from: 0, to: 4 } }],
    });
    const d = doc.diagnostics[0];
    if (d === undefined) {
      throw new Error("expected diagnostic");
    }
    expect(d.code).toBe("X1");
    expect(d.range?.from).toBe(0);
    expect(d.range?.to).toBe(4);
  });
});

describe("fromWasm — primitive expectations", () => {
  it("expectObject rejects null / arrays / scalars", () => {
    expect(() => fromWasm(null)).toThrow(/expected object/);
    expect(() => fromWasm([])).toThrow(/expected object/);
    expect(() => fromWasm("x")).toThrow(/expected object/);
  });

  it("expectArray rejects non-arrays", () => {
    expect(() => fromWasm({ blocks: "no", diagnostics: [] })).toThrow(/expected array/);
  });

  it("expectString rejects non-strings", () => {
    expect(() => fromWasm({ blocks: [{ kind: 5, children: [] }], diagnostics: [] })).toThrow(
      /expected string/,
    );
  });

  it("expectBoolean rejects non-booleans", () => {
    expect(() =>
      fromWasm({
        blocks: [{ kind: "list", ordered: "yes", items: [] }],
        diagnostics: [],
      }),
    ).toThrow(/expected boolean/);
  });

  it("expectInt rejects non-integers", () => {
    expect(() =>
      fromWasm({
        blocks: [{ kind: "heading", level: 1.5, children: [] }],
        diagnostics: [],
      }),
    ).toThrow(/expected integer/);
  });

  it("optRange rejects malformed range objects", () => {
    expect(() =>
      fromWasm({
        blocks: [{ kind: "paragraph", children: [], range: { from: 0 } }],
        diagnostics: [],
      }),
    ).toThrow(/expected integer/);
  });

  it("describe handles array / null / typeof as fallbacks", () => {
    expect(() => fromWasm({ blocks: [42], diagnostics: [] })).toThrow(/expected object/);
    expect(() => fromWasm({ blocks: [null], diagnostics: [] })).toThrow(/expected object/);
  });

  it("optString accepts null as undefined", () => {
    const doc = fromWasm({
      blocks: [{ kind: "codeBlock", value: "x", lang: null }],
      diagnostics: [],
    });
    expect(doc.blocks[0]?.kind).toBe("codeBlock");
  });

  it("optInt accepts null as undefined", () => {
    const doc = fromWasm({
      blocks: [{ kind: "list", ordered: true, items: [], start: null }],
      diagnostics: [],
    });
    expect(doc.blocks[0]?.kind).toBe("list");
  });

  it("optRange accepts null as undefined", () => {
    const doc = fromWasm({
      blocks: [{ kind: "paragraph", children: [], range: null }],
      diagnostics: [],
    });
    expect(doc.blocks[0]?.kind).toBe("paragraph");
  });
});

describe("fromWasm — pass-through ranges and source lines", () => {
  it("preserves block.range and sourceLine", () => {
    const doc = fromWasm({
      blocks: [
        {
          kind: "paragraph",
          children: [],
          range: { from: 0, to: 10 },
          sourceLine: 3,
        },
      ],
      diagnostics: [],
    });
    const block = doc.blocks[0];
    if (block === undefined || block.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    expect(block.range?.from).toBe(0);
    expect(block.range?.to).toBe(10);
    expect(block.sourceLine).toBe(3);
  });

  it("preserves inline.range", () => {
    const doc = fromWasm({
      blocks: [
        {
          kind: "paragraph",
          children: [{ kind: "text", value: "x", range: { from: 0, to: 1 } }],
        },
      ],
      diagnostics: [],
    });
    const block = doc.blocks[0];
    if (block === undefined || block.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const inline = block.children[0];
    if (inline === undefined || inline.kind !== "text") {
      throw new Error("expected text");
    }
    expect(inline.range?.from).toBe(0);
  });
});
