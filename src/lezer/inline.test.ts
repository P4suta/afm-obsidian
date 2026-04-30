// Lezer parser integration tests.
//
// We use the upstream `@lezer/markdown` parser, configure it with the
// afm extension, and inspect the resulting Tree by serialising it via
// `cursor`. This catches regressions in the inline parser implementations
// (ruby/bouten/gaiji/annotation) and the surrounding markdown
// integration (e.g., heading containing ruby, list item containing
// bouten).

import { parser as defaultParser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { afmExtension } from "./config";

const parser = defaultParser.configure([afmExtension]);

function structure(source: string): string {
  const tree = parser.parse(source);
  const out: string[] = [];
  const cursor = tree.cursor();
  do {
    if (cursor.name !== "Document" && cursor.name !== "Paragraph") {
      out.push(cursor.name);
    }
  } while (cursor.next());
  return out.join(",");
}

describe("afm Lezer inline parsers", () => {
  it("parses explicit ruby", () => {
    const s = structure("これは｜漢字《かんじ》です");
    expect(s).toContain("AfmRuby");
    expect(s).toContain("AfmRubyMark");
    expect(s).toContain("AfmRubyBase");
    expect(s).toContain("AfmRubyReading");
  });

  it("parses bouten with double angle fences", () => {
    const s = structure("ここは《《重要》》です");
    expect(s).toContain("AfmBouten");
    expect(s).toContain("AfmBoutenBody");
    expect(s).toContain("AfmBoutenMark");
  });

  it("parses gaiji (※［＃...］) including the longer prefix", () => {
    const s = structure("ここで※［＃改ページ］");
    expect(s).toContain("AfmGaiji");
    expect(s).toContain("AfmGaijiMark");
    expect(s).toContain("AfmGaijiPayload");
    // Gaiji must NOT also be matched as Annotation: the gaiji parser
    // consumes the entire "※［＃...]" so the annotation parser never sees it.
    expect(s).not.toContain("AfmAnnotation");
  });

  it("parses annotation (［＃...］)", () => {
    const s = structure("テキスト［＃ここから２字下げ］");
    expect(s).toContain("AfmAnnotation");
    expect(s).toContain("AfmAnnotationPayload");
  });

  it("ignores ruby with empty base or reading", () => {
    expect(structure("｜《読》")).not.toContain("AfmRuby");
    expect(structure("｜base《》")).not.toContain("AfmRuby");
  });

  it("ignores bouten with empty body", () => {
    expect(structure("《《》》")).not.toContain("AfmBouten");
  });

  it("ignores annotations with empty payload", () => {
    expect(structure("［＃］")).not.toContain("AfmAnnotation");
  });

  it("does not match ruby across a newline", () => {
    expect(structure("｜start\n《reading》")).not.toContain("AfmRuby");
  });

  it("does not match bouten across a newline", () => {
    expect(structure("《《start\n》》")).not.toContain("AfmBouten");
  });

  it("does not match annotation across a newline", () => {
    expect(structure("［＃start\n］")).not.toContain("AfmAnnotation");
  });

  it("does not match gaiji when the trigger lacks the bracket / hash", () => {
    expect(structure("※abc")).not.toContain("AfmGaiji");
    expect(structure("※［abc］")).not.toContain("AfmGaiji");
  });

  it("does not match annotation when the trigger lacks the hash", () => {
    expect(structure("［abc］")).not.toContain("AfmAnnotation");
  });

  it("plays nicely with markdown headings", () => {
    const s = structure("# ｜見出し《みだし》");
    expect(s).toContain("ATXHeading1");
    expect(s).toContain("AfmRuby");
  });

  it("plays nicely with markdown emphasis surrounding ruby", () => {
    const s = structure("**強調｜漢字《かんじ》強調**");
    expect(s).toContain("StrongEmphasis");
    expect(s).toContain("AfmRuby");
  });

  it("respects the SCAN_LIMIT for ruby (no match if reading is far)", () => {
    const longBase = "x".repeat(200);
    const s = structure(`｜${longBase}《reading》`);
    expect(s).not.toContain("AfmRuby");
  });
});
