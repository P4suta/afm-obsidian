import { beforeEach, describe, expect, it } from "vitest";
import type { IRBlock, IRDocument, IRInline } from "../ir/types";
import { renderHtml } from "./html";

const text = (value: string): IRInline => ({ kind: "text", value });

function fragmentToHtml(frag: DocumentFragment): string {
  const wrapper = document.createElement("div");
  wrapper.appendChild(frag);
  return wrapper.innerHTML;
}

function renderOne(block: IRBlock): string {
  const doc: IRDocument = { blocks: [block], diagnostics: [] };
  return fragmentToHtml(renderHtml(doc));
}

describe("renderHtml — empty document", () => {
  it("returns an empty fragment for {blocks:[],diagnostics:[]}", () => {
    const html = fragmentToHtml(renderHtml({ blocks: [], diagnostics: [] }));
    expect(html).toBe("");
  });
});

describe("renderHtml — block elements", () => {
  it("renders paragraphs as <p>", () => {
    expect(renderOne({ kind: "paragraph", children: [text("hi")] })).toBe("<p>hi</p>");
  });

  it("renders heading levels 1–6", () => {
    for (let level = 1 as 1 | 2 | 3 | 4 | 5 | 6; level <= 6; level = (level + 1) as typeof level) {
      const html = renderOne({ kind: "heading", level, children: [text("h")] });
      expect(html).toBe(`<h${level}>h</h${level}>`);
    }
  });

  it("renders blockquote with nested paragraph", () => {
    const html = renderOne({
      kind: "blockquote",
      children: [{ kind: "paragraph", children: [text("inside")] }],
    });
    expect(html).toBe("<blockquote><p>inside</p></blockquote>");
  });

  it("renders unordered list", () => {
    const html = renderOne({
      kind: "list",
      ordered: false,
      items: [
        { children: [{ kind: "paragraph", children: [text("a")] }] },
        { children: [{ kind: "paragraph", children: [text("b")] }] },
      ],
    });
    expect(html).toBe("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
  });

  it("renders ordered list with default start (1) without explicit attr", () => {
    const html = renderOne({
      kind: "list",
      ordered: true,
      items: [{ children: [{ kind: "paragraph", children: [text("a")] }] }],
    });
    expect(html).toBe("<ol><li><p>a</p></li></ol>");
  });

  it("renders ordered list with start attribute when set to non-1", () => {
    const html = renderOne({
      kind: "list",
      ordered: true,
      start: 5,
      items: [{ children: [{ kind: "paragraph", children: [text("a")] }] }],
    });
    expect(html).toContain('<ol start="5">');
  });

  it("renders codeBlock with language class", () => {
    const html = renderOne({ kind: "codeBlock", value: "x = 1", lang: "ts" });
    expect(html).toBe('<pre><code class="language-ts">x = 1</code></pre>');
  });

  it("renders codeBlock without language when none given", () => {
    const html = renderOne({ kind: "codeBlock", value: "raw" });
    expect(html).toBe("<pre><code>raw</code></pre>");
  });

  it("renders thematicBreak as <hr>", () => {
    expect(renderOne({ kind: "thematicBreak" })).toBe("<hr>");
  });

  it("renders table with header and rows", () => {
    const html = renderOne({
      kind: "table",
      header: { cells: [[text("h1")], [text("h2")]] },
      rows: [{ cells: [[text("a")], [text("b")]] }],
      align: ["left", "right"],
    });
    expect(html).toContain("<table>");
    expect(html).toContain("<th");
    expect(html).toContain("<td");
    expect(html).toContain("text-align: left");
    expect(html).toContain("text-align: right");
  });

  it("renders table with no body rows", () => {
    const html = renderOne({
      kind: "table",
      header: { cells: [[text("h")]] },
      rows: [],
      align: ["default"],
    });
    expect(html).toContain("<table>");
    expect(html).not.toContain("<tbody>");
  });

  it("renders container variants", () => {
    for (const subtype of ["indent", "alignEnd", "keigakomi", "warichu"] as const) {
      const html = renderOne({
        kind: "container",
        subtype,
        children: [{ kind: "paragraph", children: [text("inside")] }],
      });
      expect(html).toContain("afm-container");
      expect(html).toContain("<p>inside</p>");
    }
  });

  it("renders container with indent level as a CSS variable", () => {
    const html = renderOne({
      kind: "container",
      subtype: "indent",
      indentLevel: 2,
      children: [{ kind: "paragraph", children: [text("x")] }],
    });
    expect(html).toContain("--afm-indent-level: 2");
  });

  it("renders pageBreak / sectionBreak", () => {
    expect(renderOne({ kind: "pageBreak" })).toBe('<div class="afm-page-break"></div>');
    expect(renderOne({ kind: "sectionBreak", subtype: "改丁" })).toContain(
      "afm-section-break-改丁",
    );
  });

  it("attaches data-afm-source-line on top-level blocks when set", () => {
    const html = renderOne({ kind: "paragraph", children: [text("x")], sourceLine: 7 });
    expect(html).toContain('data-afm-source-line="7"');
  });

  it("does NOT attach data-afm-source-line on nested children", () => {
    const html = renderOne({
      kind: "blockquote",
      sourceLine: 2,
      children: [{ kind: "paragraph", children: [text("inner")], sourceLine: 3 }],
    });
    expect(html).toContain('<blockquote data-afm-source-line="2">');
    expect(html).not.toContain('<p data-afm-source-line="3">');
  });
});

describe("renderHtml — inline elements", () => {
  const inline = (...children: IRInline[]): string => renderOne({ kind: "paragraph", children });

  it("renders plain text", () => {
    expect(inline(text("hello"))).toBe("<p>hello</p>");
  });

  it("renders code spans", () => {
    expect(inline({ kind: "code", value: "x" })).toBe("<p><code>x</code></p>");
  });

  it("renders strong / emphasis", () => {
    expect(inline({ kind: "strong", children: [text("b")] })).toBe("<p><strong>b</strong></p>");
    expect(inline({ kind: "emphasis", children: [text("i")] })).toBe("<p><em>i</em></p>");
  });

  it("renders link with href and optional title", () => {
    expect(inline({ kind: "link", href: "#a", children: [text("x")] })).toBe(
      '<p><a href="#a">x</a></p>',
    );
    expect(inline({ kind: "link", href: "#a", title: "tip", children: [text("x")] })).toContain(
      'title="tip"',
    );
  });

  it("renders hard line break as <br>", () => {
    expect(inline({ kind: "lineBreak", hard: true })).toBe("<p><br></p>");
  });

  it("renders soft line break as a newline text node", () => {
    expect(inline({ kind: "lineBreak", hard: false })).toBe("<p>\n</p>");
  });

  it("renders ruby with <ruby>+<rt>", () => {
    const html = inline({
      kind: "ruby",
      base: [text("漢字")],
      reading: "かんじ",
      explicit: true,
    });
    expect(html).toContain("<ruby>漢字<rt>かんじ</rt></ruby>");
  });

  it("renders double-ruby with two <rt> elements and the modifier class", () => {
    const html = inline({
      kind: "doubleRuby",
      base: [text("漢")],
      outer: "out",
      inner: "in",
    });
    expect(html).toContain('class="afm-double-ruby"');
    expect(html).toMatch(/<rt>out<\/rt><rt>in<\/rt>/);
  });

  it("renders bouten with sesame style and right position", () => {
    const html = inline({
      kind: "bouten",
      children: [text("強")],
      style: "sesame",
      position: "right",
    });
    expect(html).toContain("afm-bouten");
    expect(html).toContain("afm-bouten-goma");
    expect(html).toContain("afm-bouten-right");
  });

  it("renders bouten with non-sesame styles via data attribute", () => {
    for (const style of ["circle", "filledCircle", "dot", "triangle"] as const) {
      const html = inline({
        kind: "bouten",
        children: [text("x")],
        style,
        position: "left",
      });
      expect(html).toContain(`data-afm-bouten-style="${style}"`);
      expect(html).toContain("afm-bouten-left");
    }
  });

  it("renders bouten with over/under positions correctly", () => {
    const over = inline({
      kind: "bouten",
      children: [text("x")],
      style: "sesame",
      position: "over",
    });
    const under = inline({
      kind: "bouten",
      children: [text("x")],
      style: "sesame",
      position: "under",
    });
    expect(over).toContain("afm-bouten-right");
    expect(under).toContain("afm-bouten-left");
  });

  it("renders gaiji with codepoint / description / fallback", () => {
    const cp = inline({ kind: "gaiji", codepoint: "U+1234" });
    expect(cp).toContain('data-afm-gaiji-codepoint="U+1234"');
    expect(cp).toContain("U+1234");

    const desc = inline({ kind: "gaiji", description: "魚＋花" });
    expect(desc).toContain("魚＋花");

    const fb = inline({ kind: "gaiji", fallbackText: "〔魚花〕" });
    expect(fb).toContain("〔魚花〕");
  });

  it("renders gaiji without any metadata using a placeholder", () => {
    expect(inline({ kind: "gaiji" })).toContain("〔gaiji〕");
  });

  it("renders TCY", () => {
    expect(inline({ kind: "tcy", text: "21" })).toBe('<p><span class="afm-tcy">21</span></p>');
  });

  it("renders annotation using resolved text when set, else raw payload", () => {
    expect(inline({ kind: "annotation", payload: "改ページ" })).toContain("改ページ");
    expect(inline({ kind: "annotation", payload: "raw", resolved: "human-friendly" })).toContain(
      "human-friendly",
    );
  });
});

describe("renderHtml — full document smoke", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders a multi-block document end-to-end", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "heading", level: 1, children: [text("Title")], sourceLine: 1 },
        {
          kind: "paragraph",
          children: [
            text("これは"),
            { kind: "ruby", base: [text("漢字")], reading: "かんじ", explicit: true },
            text("です。"),
          ],
          sourceLine: 3,
        },
        { kind: "thematicBreak", sourceLine: 5 },
      ],
      diagnostics: [],
    };
    const html = fragmentToHtml(renderHtml(doc));
    expect(html).toContain("<h1");
    expect(html).toContain("Title");
    expect(html).toContain("<ruby>漢字<rt>かんじ</rt></ruby>");
    expect(html).toContain("<hr");
  });
});
