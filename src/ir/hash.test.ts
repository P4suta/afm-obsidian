import { describe, expect, it } from "vitest";
import { hashBlock, hashDiagnostic, hashDocument, hashInline } from "./hash";
import { type IRBlock, type IRDiagnostic, type IRDocument, type IRInline, mkRange } from "./types";

const text = (value: string): IRInline => ({ kind: "text", value });
const para = (...children: IRInline[]): IRBlock => ({ kind: "paragraph", children });

describe("hashInline — equality and disagreement", () => {
  it("yields identical hashes for structurally identical inlines", () => {
    const a: IRInline = { kind: "text", value: "hello" };
    const b: IRInline = { kind: "text", value: "hello" };
    expect(hashInline(a)).toBe(hashInline(b));
  });

  it("disagrees when the kind differs (strong vs emphasis on same children)", () => {
    const child = text("hi");
    const strong: IRInline = { kind: "strong", children: [child] };
    const emph: IRInline = { kind: "emphasis", children: [child] };
    expect(hashInline(strong)).not.toBe(hashInline(emph));
  });

  it("disagrees when text content differs", () => {
    expect(hashInline(text("a"))).not.toBe(hashInline(text("b")));
  });

  it("disagrees when the range differs (when present)", () => {
    const a: IRInline = { kind: "text", value: "x", range: mkRange(0, 1) };
    const b: IRInline = { kind: "text", value: "x", range: mkRange(2, 3) };
    expect(hashInline(a)).not.toBe(hashInline(b));
  });

  it("treats a node without a range as different from a node with a range (even if zero-width)", () => {
    const noRange: IRInline = { kind: "text", value: "x" };
    const withRange: IRInline = { kind: "text", value: "x", range: mkRange(0, 0) };
    expect(hashInline(noRange)).not.toBe(hashInline(withRange));
  });

  it("hashes ruby and double-ruby distinctly even when the rendered form would be similar", () => {
    const ruby: IRInline = { kind: "ruby", base: [text("漢")], reading: "かん", explicit: true };
    const dbl: IRInline = {
      kind: "doubleRuby",
      base: [text("漢")],
      outer: "かん",
      inner: "kan",
    };
    expect(hashInline(ruby)).not.toBe(hashInline(dbl));
  });

  it("hashes bouten with style/position metadata", () => {
    const a: IRInline = {
      kind: "bouten",
      children: [text("強調")],
      style: "sesame",
      position: "right",
    };
    const b: IRInline = {
      kind: "bouten",
      children: [text("強調")],
      style: "circle",
      position: "right",
    };
    expect(hashInline(a)).not.toBe(hashInline(b));
  });

  it("hashes gaiji disjointly across codepoint vs description", () => {
    const cp: IRInline = { kind: "gaiji", codepoint: "U+1234" };
    const desc: IRInline = { kind: "gaiji", description: "魚＋花" };
    expect(hashInline(cp)).not.toBe(hashInline(desc));
  });

  it("hashes lineBreak distinctly between hard and soft", () => {
    expect(hashInline({ kind: "lineBreak", hard: true })).not.toBe(
      hashInline({ kind: "lineBreak", hard: false }),
    );
  });

  it("hashes link with href and children", () => {
    const a: IRInline = { kind: "link", href: "#a", children: [text("x")] };
    const b: IRInline = { kind: "link", href: "#b", children: [text("x")] };
    expect(hashInline(a)).not.toBe(hashInline(b));
  });

  it("hashes code identically for identical content", () => {
    const a: IRInline = { kind: "code", value: "x" };
    const b: IRInline = { kind: "code", value: "x" };
    expect(hashInline(a)).toBe(hashInline(b));
  });

  it("hashes tcy by text content", () => {
    expect(hashInline({ kind: "tcy", text: "21" })).not.toBe(
      hashInline({ kind: "tcy", text: "10" }),
    );
  });

  it("hashes annotation by payload and resolved fields", () => {
    const a: IRInline = { kind: "annotation", payload: "ここから２字下げ" };
    const b: IRInline = { kind: "annotation", payload: "ここから４字下げ" };
    expect(hashInline(a)).not.toBe(hashInline(b));
  });
});

describe("hashBlock", () => {
  it("yields identical hashes for structurally identical blocks", () => {
    expect(hashBlock(para(text("a")))).toBe(hashBlock(para(text("a"))));
  });

  it("disagrees on heading level", () => {
    const h1: IRBlock = { kind: "heading", level: 1, children: [text("x")] };
    const h2: IRBlock = { kind: "heading", level: 2, children: [text("x")] };
    expect(hashBlock(h1)).not.toBe(hashBlock(h2));
  });

  it("hashes blockquote by nested children", () => {
    const a: IRBlock = { kind: "blockquote", children: [para(text("a"))] };
    const b: IRBlock = { kind: "blockquote", children: [para(text("b"))] };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });

  it("hashes list by items and ordered flag", () => {
    const item = { children: [para(text("a"))] };
    const ordered: IRBlock = { kind: "list", ordered: true, items: [item] };
    const unordered: IRBlock = { kind: "list", ordered: false, items: [item] };
    expect(hashBlock(ordered)).not.toBe(hashBlock(unordered));
  });

  it("hashes list with explicit start number", () => {
    const item = { children: [para(text("a"))] };
    const start1: IRBlock = { kind: "list", ordered: true, start: 1, items: [item] };
    const start5: IRBlock = { kind: "list", ordered: true, start: 5, items: [item] };
    expect(hashBlock(start1)).not.toBe(hashBlock(start5));
  });

  it("hashes codeBlock by lang and value", () => {
    const a: IRBlock = { kind: "codeBlock", value: "x", lang: "ts" };
    const b: IRBlock = { kind: "codeBlock", value: "x", lang: "rs" };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });

  it("hashes thematicBreak deterministically", () => {
    expect(hashBlock({ kind: "thematicBreak" })).toBe(hashBlock({ kind: "thematicBreak" }));
  });

  it("hashes table by header / rows / align", () => {
    const cell = (s: string) => [text(s)];
    const a: IRBlock = {
      kind: "table",
      header: { cells: [cell("h1"), cell("h2")] },
      rows: [{ cells: [cell("a"), cell("b")] }],
      align: ["left", "right"],
    };
    const b: IRBlock = {
      kind: "table",
      header: { cells: [cell("h1"), cell("h2")] },
      rows: [{ cells: [cell("a"), cell("b")] }],
      align: ["right", "left"],
    };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });

  it("hashes container by subtype and indent level", () => {
    const inner = para(text("x"));
    const a: IRBlock = { kind: "container", subtype: "indent", indentLevel: 2, children: [inner] };
    const b: IRBlock = { kind: "container", subtype: "indent", indentLevel: 4, children: [inner] };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });

  it("hashes pageBreak deterministically", () => {
    expect(hashBlock({ kind: "pageBreak" })).toBe(hashBlock({ kind: "pageBreak" }));
  });

  it("hashes sectionBreak by subtype", () => {
    const a: IRBlock = { kind: "sectionBreak", subtype: "改丁" };
    const b: IRBlock = { kind: "sectionBreak", subtype: "改見開き" };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });

  it("differentiates blocks by sourceLine when set", () => {
    const a: IRBlock = { kind: "paragraph", children: [text("x")], sourceLine: 1 };
    const b: IRBlock = { kind: "paragraph", children: [text("x")], sourceLine: 2 };
    expect(hashBlock(a)).not.toBe(hashBlock(b));
  });
});

describe("hashDiagnostic", () => {
  it("hashes by level / code / message / range", () => {
    const a: IRDiagnostic = { level: "warn", message: "m", code: "c1" };
    const b: IRDiagnostic = { level: "warn", message: "m", code: "c2" };
    expect(hashDiagnostic(a)).not.toBe(hashDiagnostic(b));
  });

  it("treats identical diagnostics as equal", () => {
    const a: IRDiagnostic = { level: "info", message: "x" };
    const b: IRDiagnostic = { level: "info", message: "x" };
    expect(hashDiagnostic(a)).toBe(hashDiagnostic(b));
  });
});

describe("hashDocument", () => {
  const sample: IRDocument = {
    blocks: [para(text("hello"))],
    diagnostics: [],
  };

  it("is deterministic for the same document twice", () => {
    expect(hashDocument(sample)).toBe(hashDocument(sample));
  });

  it("disagrees when blocks change", () => {
    const other: IRDocument = { blocks: [para(text("world"))], diagnostics: [] };
    expect(hashDocument(sample)).not.toBe(hashDocument(other));
  });

  it("disagrees when diagnostics differ", () => {
    const withDiag: IRDocument = {
      ...sample,
      diagnostics: [{ level: "warn", message: "x" }],
    };
    expect(hashDocument(sample)).not.toBe(hashDocument(withDiag));
  });
});
