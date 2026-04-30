import { describe, expect, it } from "vitest";
import type { IRDocument, IRInline } from "../ir/types";
import { mkRange } from "../ir/types";
import { renderSemanticTokens } from "./semantic";

const text = (value: string): IRInline => ({ kind: "text", value });

describe("renderSemanticTokens", () => {
  it("emits no tokens for plain blocks without afm syntax", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "paragraph", children: [text("hello")] }],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toEqual([]);
  });

  it("emits a ruby token", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "paragraph",
          children: [
            {
              kind: "ruby",
              base: [text("漢")],
              reading: "かん",
              explicit: true,
              range: mkRange(0, 6),
            },
          ],
        },
      ],
      diagnostics: [],
    };
    const tokens = renderSemanticTokens(doc);
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.kind).toBe("ruby");
    expect(tokens[0]?.meta?.reading).toBe("かん");
  });

  it("emits ruby with double-ruby metadata", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "paragraph",
          children: [
            {
              kind: "doubleRuby",
              base: [text("漢")],
              outer: "out",
              inner: "in",
              range: mkRange(0, 4),
            },
          ],
        },
      ],
      diagnostics: [],
    };
    const tokens = renderSemanticTokens(doc);
    expect(tokens[0]?.meta?.outer).toBe("out");
    expect(tokens[0]?.meta?.inner).toBe("in");
  });

  it("walks nested structures (blockquote → paragraph → ruby)", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "blockquote",
          children: [
            {
              kind: "paragraph",
              children: [
                {
                  kind: "ruby",
                  base: [text("x")],
                  reading: "y",
                  explicit: true,
                  range: mkRange(0, 5),
                },
              ],
            },
          ],
        },
      ],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toHaveLength(1);
  });

  it("walks list items", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "list",
          ordered: false,
          items: [
            {
              children: [
                {
                  kind: "paragraph",
                  children: [
                    {
                      kind: "bouten",
                      children: [text("x")],
                      style: "sesame",
                      position: "right",
                      range: mkRange(0, 3),
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      diagnostics: [],
    };
    const tokens = renderSemanticTokens(doc);
    expect(tokens[0]?.kind).toBe("bouten");
  });

  it("walks tables (header + body cells)", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "table",
          header: {
            cells: [
              [
                {
                  kind: "ruby",
                  base: [text("h")],
                  reading: "ḣ",
                  explicit: true,
                  range: mkRange(0, 3),
                },
              ],
            ],
          },
          rows: [
            {
              cells: [
                [
                  {
                    kind: "ruby",
                    base: [text("a")],
                    reading: "ȧ",
                    explicit: true,
                    range: mkRange(4, 7),
                  },
                ],
              ],
            },
          ],
          align: ["default"],
        },
      ],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toHaveLength(2);
  });

  it("emits container / pageBreak / sectionBreak tokens with metadata", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "container",
          subtype: "indent",
          indentLevel: 2,
          children: [],
          range: mkRange(0, 10),
        },
        { kind: "pageBreak", range: mkRange(10, 11) },
        { kind: "sectionBreak", subtype: "改丁", range: mkRange(11, 12) },
      ],
      diagnostics: [],
    };
    const kinds = renderSemanticTokens(doc).map((t) => t.kind);
    expect(kinds).toEqual(["container", "pageBreak", "sectionBreak"]);
  });

  it("emits gaiji / tcy / annotation tokens with meta", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "paragraph",
          children: [
            { kind: "gaiji", codepoint: "U+1234", description: "魚＋花", range: mkRange(0, 4) },
            { kind: "tcy", text: "21", range: mkRange(4, 8) },
            { kind: "annotation", payload: "改頁", resolved: "page-break", range: mkRange(8, 12) },
          ],
        },
      ],
      diagnostics: [],
    };
    const tokens = renderSemanticTokens(doc);
    expect(tokens.map((t) => t.kind)).toEqual(["gaiji", "tcy", "annotation"]);
    expect(tokens[2]?.meta?.resolved).toBe("page-break");
  });

  it("skips tokens for nodes without ranges", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "paragraph", children: [{ kind: "ruby", base: [], reading: "x", explicit: true }] },
      ],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toEqual([]);
  });

  it("ignores text / code / lineBreak / codeBlock / thematicBreak", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "codeBlock", value: "x" },
        { kind: "thematicBreak" },
        {
          kind: "paragraph",
          children: [
            text("plain"),
            { kind: "code", value: "x" },
            { kind: "lineBreak", hard: true },
          ],
        },
      ],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toEqual([]);
  });

  it("descends into strong / emphasis / link wrappers", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "paragraph",
          children: [
            {
              kind: "strong",
              children: [
                {
                  kind: "ruby",
                  base: [text("x")],
                  reading: "y",
                  explicit: true,
                  range: mkRange(0, 3),
                },
              ],
            },
            {
              kind: "emphasis",
              children: [
                {
                  kind: "bouten",
                  children: [text("x")],
                  style: "sesame",
                  position: "right",
                  range: mkRange(3, 6),
                },
              ],
            },
            {
              kind: "link",
              href: "#",
              children: [
                {
                  kind: "annotation",
                  payload: "p",
                  range: mkRange(6, 9),
                },
              ],
            },
          ],
        },
      ],
      diagnostics: [],
    };
    const kinds = renderSemanticTokens(doc).map((t) => t.kind);
    expect(kinds).toEqual(["ruby", "bouten", "annotation"]);
  });
});

// Block kinds that don't produce children but are still valid IR shapes.
describe("renderSemanticTokens — block kinds without afm tokens", () => {
  it("handles container with no afm content inside", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "container", subtype: "warichu", children: [{ kind: "thematicBreak" }] }],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toEqual([]);
  });

  it("handles pageBreak / sectionBreak without ranges", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "pageBreak" }, { kind: "sectionBreak", subtype: "改ページ" }],
      diagnostics: [],
    };
    expect(renderSemanticTokens(doc)).toEqual([]);
  });
});
