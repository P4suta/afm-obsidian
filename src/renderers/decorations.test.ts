// Decoration renderer integration tests.
//
// Uses a real CM6 EditorState configured with @lezer/markdown +
// the afm extension, and asserts on the candidate list returned by
// `collectAfmDecorations`. The actual `Decoration` instances are
// validated via the `buildDecorationSet` helper which exercises the
// cursor-touch branching (mark vs replace).

import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { parser as defaultParser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { afmExtension } from "../lezer";
import { buildDecorationSet, collectAfmDecorations, selectionTouches } from "./decorations";

const afmParser = defaultParser.configure([afmExtension]);

function makeState(text: string, selectionAt: number = 0): EditorState {
  return EditorState.create({
    doc: text,
    selection: { anchor: selectionAt },
    extensions: [markdown({ base: { parser: afmParser, codeParser: () => null } as never })],
  });
}

describe("collectAfmDecorations", () => {
  it("finds explicit ruby and extracts base + reading", () => {
    const state = makeState("｜漢字《かんじ》です");
    const cs = collectAfmDecorations(state, { from: 0, to: state.doc.length });
    expect(cs.length).toBeGreaterThanOrEqual(1);
    const ruby = cs.find((c) => c.kind === "ruby");
    expect(ruby).toBeDefined();
    expect(ruby?.base).toBe("漢字");
    expect(ruby?.reading).toBe("かんじ");
  });

  it("finds bouten and extracts payload", () => {
    const state = makeState("ここは《《重要》》です");
    const cs = collectAfmDecorations(state, { from: 0, to: state.doc.length });
    const bouten = cs.find((c) => c.kind === "bouten");
    expect(bouten).toBeDefined();
    expect(bouten?.payload).toBe("重要");
  });

  it("finds gaiji and extracts payload", () => {
    const state = makeState("※［＃改ページ］");
    const cs = collectAfmDecorations(state, { from: 0, to: state.doc.length });
    const gaiji = cs.find((c) => c.kind === "gaiji");
    expect(gaiji).toBeDefined();
    expect(gaiji?.payload).toBe("改ページ");
  });

  it("finds annotation and extracts payload", () => {
    const state = makeState("text［＃ここから２字下げ］");
    const cs = collectAfmDecorations(state, { from: 0, to: state.doc.length });
    const annot = cs.find((c) => c.kind === "annotation");
    expect(annot).toBeDefined();
    expect(annot?.payload).toBe("ここから２字下げ");
  });

  it("emits empty list for plain prose", () => {
    const state = makeState("hello world without any sentinels");
    const cs = collectAfmDecorations(state, { from: 0, to: state.doc.length });
    expect(cs).toEqual([]);
  });

  it("scopes results to the viewport range", () => {
    const text = "｜A《a》 plain ｜B《b》";
    const state = makeState(text);
    // Viewport covers only the first ruby.
    const idxOfPlain = text.indexOf("plain");
    const cs = collectAfmDecorations(state, { from: 0, to: idxOfPlain });
    expect(cs.length).toBe(1);
    expect(cs[0]?.base).toBe("A");
  });
});

describe("selectionTouches", () => {
  it("returns true when selection overlaps the range", () => {
    const state = makeState("｜漢字《かんじ》", 2);
    expect(selectionTouches(state, 0, 4)).toBe(true);
  });

  it("returns false when selection sits outside the range", () => {
    const state = makeState("hello｜漢字《かんじ》", 1);
    expect(selectionTouches(state, 5, 12)).toBe(false);
  });

  it("returns true when selection exactly touches the boundary", () => {
    const state = makeState("ab", 1);
    expect(selectionTouches(state, 1, 2)).toBe(true);
  });
});

describe("buildDecorationSet", () => {
  it("uses mark decoration when cursor touches a ruby", () => {
    // Cursor inside the ruby
    const text = "｜漢字《かんじ》";
    const state = makeState(text, 2);
    const cs = collectAfmDecorations(state, { from: 0, to: text.length });
    const set = buildDecorationSet(cs, state);
    let usedMark = false;
    set.between(0, text.length, (_from, _to, value) => {
      // Mark decorations have spec.class. Replace decorations have spec.widget.
      const spec = (value as unknown as { spec: { class?: string; widget?: unknown } }).spec;
      if (spec.class !== undefined) {
        usedMark = true;
      }
    });
    expect(usedMark).toBe(true);
  });

  it("uses replace decoration when cursor is outside a ruby", () => {
    const text = "｜漢字《かんじ》です";
    const state = makeState(text, text.length);
    const cs = collectAfmDecorations(state, { from: 0, to: text.length });
    const set = buildDecorationSet(cs, state);
    let usedReplace = false;
    set.between(0, text.length, (_from, _to, value) => {
      const spec = (value as unknown as { spec: { widget?: unknown } }).spec;
      if (spec.widget !== undefined) {
        usedReplace = true;
      }
    });
    expect(usedReplace).toBe(true);
  });

  it("emits the right decoration kind for each candidate kind", () => {
    const text = "a｜A《b》 c《《d》》 e※［＃f］ g［＃h］";
    const state = makeState(text, text.length);
    const cs = collectAfmDecorations(state, { from: 0, to: text.length });
    const set = buildDecorationSet(cs, state);
    let count = 0;
    set.between(0, text.length, () => {
      count++;
    });
    expect(count).toBeGreaterThanOrEqual(4);
  });
});
