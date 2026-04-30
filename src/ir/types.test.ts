import { describe, expect, it } from "vitest";
import {
  BLOCK_KINDS,
  INLINE_KINDS,
  type IRBlock,
  type IRInline,
  isBlock,
  isInline,
  mkRange,
  shiftRange,
} from "./types";

describe("mkRange", () => {
  it("constructs a SourceRange for valid bounds", () => {
    const r = mkRange(0, 5);
    expect(r.from).toBe(0);
    expect(r.to).toBe(5);
  });

  it("allows zero-width ranges", () => {
    const r = mkRange(3, 3);
    expect(r.from).toBe(3);
    expect(r.to).toBe(3);
  });

  it("rejects negative indices", () => {
    expect(() => mkRange(-1, 5)).toThrow(/invalid bounds/);
  });

  it("rejects to < from", () => {
    expect(() => mkRange(5, 3)).toThrow(/invalid bounds/);
  });

  it("rejects non-integer bounds", () => {
    expect(() => mkRange(0.5, 5)).toThrow(/invalid bounds/);
    expect(() => mkRange(0, 5.5)).toThrow(/invalid bounds/);
  });
});

describe("shiftRange", () => {
  it("translates range by the given offset", () => {
    const r = mkRange(2, 7);
    const shifted = shiftRange(r, 10);
    expect(shifted.from).toBe(12);
    expect(shifted.to).toBe(17);
  });

  it("preserves zero-width ranges", () => {
    const r = mkRange(4, 4);
    const shifted = shiftRange(r, 5);
    expect(shifted.from).toBe(9);
    expect(shifted.to).toBe(9);
  });

  it("rejects shifts that produce negative bounds", () => {
    const r = mkRange(2, 5);
    expect(() => shiftRange(r, -10)).toThrow(/invalid bounds/);
  });
});

describe("INLINE_KINDS / BLOCK_KINDS catalogues", () => {
  it("is exhaustive — every inline node kind appears", () => {
    expect(INLINE_KINDS).toContain("text");
    expect(INLINE_KINDS).toContain("ruby");
    expect(INLINE_KINDS).toContain("bouten");
    expect(INLINE_KINDS).toContain("gaiji");
    expect(INLINE_KINDS).toContain("tcy");
    expect(INLINE_KINDS).toContain("annotation");
  });

  it("is exhaustive — every block node kind appears", () => {
    expect(BLOCK_KINDS).toContain("paragraph");
    expect(BLOCK_KINDS).toContain("heading");
    expect(BLOCK_KINDS).toContain("table");
    expect(BLOCK_KINDS).toContain("container");
    expect(BLOCK_KINDS).toContain("pageBreak");
    expect(BLOCK_KINDS).toContain("sectionBreak");
  });

  it("is disjoint between inline and block", () => {
    const overlap = (INLINE_KINDS as readonly string[]).filter((k) =>
      (BLOCK_KINDS as readonly string[]).includes(k),
    );
    expect(overlap).toEqual([]);
  });
});

describe("isInline / isBlock", () => {
  const inline: IRInline = { kind: "text", value: "hi" };
  const block: IRBlock = { kind: "paragraph", children: [inline] };

  it("classifies inline nodes correctly", () => {
    expect(isInline(inline)).toBe(true);
    expect(isBlock(inline)).toBe(false);
  });

  it("classifies block nodes correctly", () => {
    expect(isBlock(block)).toBe(true);
    expect(isInline(block)).toBe(false);
  });
});
