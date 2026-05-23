import { describe, expect, it } from "vitest";
import type { IRDocument, IRInline } from "../ir/types";
import { mkRange } from "../ir/types";
import { extractOutline } from "./outline";

const text = (value: string): IRInline => ({ kind: "text", value });

describe("extractOutline", () => {
  it("returns an empty forest for an empty document", () => {
    expect(extractOutline({ blocks: [], diagnostics: [] })).toEqual([]);
  });

  it("ignores non-heading blocks", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "paragraph", children: [text("body")] }, { kind: "thematicBreak" }],
      diagnostics: [],
    };
    expect(extractOutline(doc)).toEqual([]);
  });

  it("collects level-1 headings as siblings at the root", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "heading", level: 1, children: [text("a")], sourceLine: 1 },
        { kind: "heading", level: 1, children: [text("b")], sourceLine: 5 },
      ],
      diagnostics: [],
    };
    const out = extractOutline(doc);
    expect(out).toHaveLength(2);
    expect(out[0]?.label).toBe("a");
    expect(out[1]?.label).toBe("b");
  });

  it("nests deeper headings under shallower ones", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "heading", level: 1, children: [text("h1")], sourceLine: 1 },
        { kind: "heading", level: 2, children: [text("h2")], sourceLine: 3 },
        { kind: "heading", level: 3, children: [text("h3")], sourceLine: 5 },
        { kind: "heading", level: 2, children: [text("h2b")], sourceLine: 7 },
      ],
      diagnostics: [],
    };
    const out = extractOutline(doc);
    expect(out).toHaveLength(1);
    expect(out[0]?.children).toHaveLength(2);
    expect(out[0]?.children[0]?.label).toBe("h2");
    expect(out[0]?.children[0]?.children[0]?.label).toBe("h3");
    expect(out[0]?.children[1]?.label).toBe("h2b");
  });

  it("pops the stack to the right level on a same-level heading", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "heading", level: 2, children: [text("a")], sourceLine: 1 },
        { kind: "heading", level: 3, children: [text("a-sub")], sourceLine: 2 },
        { kind: "heading", level: 2, children: [text("b")], sourceLine: 4 },
      ],
      diagnostics: [],
    };
    const out = extractOutline(doc);
    expect(out).toHaveLength(2);
    expect(out[1]?.label).toBe("b");
  });

  it("uses 0 as the source line when the IR block omits it", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "heading", level: 1, children: [text("x")] }],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.line).toBe(0);
  });

  it("surfaces top-level afm containers under the nearest heading", () => {
    const doc: IRDocument = {
      blocks: [
        { kind: "heading", level: 1, children: [text("h")], sourceLine: 1 },
        {
          kind: "container",
          subtype: "indent",
          indentLevel: 2,
          children: [{ kind: "paragraph", children: [text("inside")] }],
          sourceLine: 3,
        },
      ],
      diagnostics: [],
    };
    const out = extractOutline(doc);
    expect(out).toHaveLength(1);
    expect(out[0]?.children).toHaveLength(1);
    expect(out[0]?.children[0]?.kind).toBe("container");
    expect(out[0]?.children[0]?.label).toContain("inside");
  });

  it("falls back to the subtype name when a container has no paragraph child", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "container", subtype: "warichu", children: [], sourceLine: 1 }],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.label).toBe("warichu");
  });

  it("includes indent level in the container label when no paragraph is present", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "container",
          subtype: "indent",
          indentLevel: 2,
          children: [{ kind: "thematicBreak" }],
          sourceLine: 1,
        },
      ],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.label).toBe("indent (2)");
  });

  it("renders sectionBreak nodes with their subtype as label", () => {
    const doc: IRDocument = {
      blocks: [{ kind: "sectionBreak", subtype: "改丁", sourceLine: 1 }],
      diagnostics: [],
    };
    const out = extractOutline(doc);
    expect(out[0]?.label).toBe("[改丁]");
    expect(out[0]?.kind).toBe("sectionBreak");
  });

  it("flattens inline content (strong / emphasis / link / ruby) when extracting heading text", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "heading",
          level: 1,
          children: [
            { kind: "strong", children: [text("Bold")] },
            { kind: "ruby", base: [text("漢")], reading: "かん", explicit: true },
            { kind: "annotation", payload: "P", resolved: "page" },
            { kind: "code", value: "code" },
            { kind: "tcy", text: "21" },
            { kind: "lineBreak", hard: true },
            { kind: "gaiji", fallbackText: "[g]" },
          ],
          sourceLine: 1,
        },
      ],
      diagnostics: [],
    };
    const label = extractOutline(doc)[0]?.label;
    expect(label).toContain("Bold");
    expect(label).toContain("漢");
    expect(label).toContain("page");
    expect(label).toContain("code");
    expect(label).toContain("21");
    expect(label).toContain("[g]");
  });

  it("uses bracket-payload form for annotations without resolved text", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "heading",
          level: 1,
          children: [{ kind: "annotation", payload: "raw" }],
        },
      ],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.label).toBe("[raw]");
  });

  it("flattens emphasis / link / doubleRuby / bouten in label extraction", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "heading",
          level: 1,
          children: [
            { kind: "emphasis", children: [text("E")] },
            { kind: "link", href: "#", children: [text("L")] },
            { kind: "doubleRuby", base: [text("D")], outer: "o", inner: "i" },
            {
              kind: "bouten",
              children: [text("B")],
              style: "sesame",
              position: "right",
            },
          ],
        },
      ],
      diagnostics: [],
    };
    const label = extractOutline(doc)[0]?.label;
    expect(label).toContain("E");
    expect(label).toContain("L");
    expect(label).toContain("D");
    expect(label).toContain("B");
  });

  it("uses an empty-string fallback for gaiji with no metadata", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "heading",
          level: 1,
          children: [text("a"), { kind: "gaiji" }, text("b")],
        },
      ],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.label).toBe("ab");
  });

  it("truncates very long container labels", () => {
    const long = "あ".repeat(80);
    const doc: IRDocument = {
      blocks: [
        {
          kind: "container",
          subtype: "indent",
          children: [{ kind: "paragraph", children: [text(long)] }],
          sourceLine: 1,
        },
      ],
      diagnostics: [],
    };
    const label = extractOutline(doc)[0]?.label ?? "";
    expect(label.endsWith("…")).toBe(true);
  });

  it("preserves ranges from the IR (smoke check via mkRange)", () => {
    const doc: IRDocument = {
      blocks: [
        {
          kind: "heading",
          level: 1,
          children: [text("h")],
          sourceLine: 5,
          range: mkRange(0, 10),
        },
      ],
      diagnostics: [],
    };
    expect(extractOutline(doc)[0]?.line).toBe(5);
  });
});
