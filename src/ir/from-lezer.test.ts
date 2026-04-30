import { parser as defaultParser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { afmExtension } from "../lezer";
import { fromLezer } from "./from-lezer";

const parser = defaultParser.configure([afmExtension]);

describe("fromLezer — block coverage", () => {
  it("turns a paragraph with text into IR", () => {
    const src = "hello world";
    const doc = fromLezer(parser.parse(src), src);
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0]?.kind).toBe("paragraph");
  });

  it("turns ATX headings into IR with the right level", () => {
    for (let level = 1; level <= 6; level++) {
      const src = `${"#".repeat(level)} Title`;
      const doc = fromLezer(parser.parse(src), src);
      const h = doc.blocks[0];
      if (h === undefined || h.kind !== "heading") {
        throw new Error(`expected heading, got ${h?.kind}`);
      }
      expect(h.level).toBe(level);
    }
  });

  it("skips unsupported block kinds", () => {
    const src = "> blockquote not supported by fallback walker";
    const doc = fromLezer(parser.parse(src), src);
    expect(doc.blocks).toEqual([]);
  });
});

describe("fromLezer — inline coverage", () => {
  it("emits ruby IR from explicit ruby syntax", () => {
    const src = "｜漢字《かんじ》";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const ruby = para.children.find((c) => c.kind === "ruby");
    expect(ruby).toBeDefined();
    if (ruby?.kind === "ruby") {
      expect(ruby.reading).toBe("かんじ");
    }
  });

  it("emits bouten IR", () => {
    const src = "ここは《《重要》》です";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const bouten = para.children.find((c) => c.kind === "bouten");
    expect(bouten).toBeDefined();
  });

  it("emits gaiji IR", () => {
    const src = "前※［＃改ページ］後";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const gaiji = para.children.find((c) => c.kind === "gaiji");
    expect(gaiji).toBeDefined();
    if (gaiji?.kind === "gaiji") {
      expect(gaiji.description).toBe("改ページ");
    }
  });

  it("emits annotation IR", () => {
    const src = "x［＃ここから２字下げ］y";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const annot = para.children.find((c) => c.kind === "annotation");
    expect(annot).toBeDefined();
    if (annot?.kind === "annotation") {
      expect(annot.payload).toBe("ここから２字下げ");
    }
  });

  it("interleaves text and afm nodes correctly", () => {
    const src = "前｜漢《よ》後";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    const kinds = para.children.map((c) => c.kind);
    expect(kinds).toContain("text");
    expect(kinds).toContain("ruby");
  });

  it("handles paragraphs without afm syntax (just text)", () => {
    const src = "plain text only";
    const doc = fromLezer(parser.parse(src), src);
    const para = doc.blocks[0];
    if (para === undefined || para.kind !== "paragraph") {
      throw new Error("expected paragraph");
    }
    expect(para.children).toHaveLength(1);
    expect(para.children[0]?.kind).toBe("text");
  });

  it("returns empty blocks for empty source", () => {
    const doc = fromLezer(parser.parse(""), "");
    expect(doc.blocks).toEqual([]);
  });
});
