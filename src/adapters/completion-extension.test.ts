// Test the completion source as a pure function with synthesised
// CM6 contexts. Avoids spinning up an EditorView (no DOM required).

import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { afmCompletionSource, createAfmCompletion } from "./completion-extension";

function contextAt(doc: string, pos: number, explicit: boolean = false): CompletionContext {
  const state = EditorState.create({ doc });
  // Synthesise just the bits the completion source touches.
  return {
    state,
    pos,
    explicit,
    aborted: false,
    matchBefore() {
      return null;
    },
    tokenBefore() {
      return null;
    },
    addEventListener() {},
  } as unknown as CompletionContext;
}

describe("afmCompletionSource", () => {
  it("returns null when no trigger and not explicit", () => {
    const cx = contextAt("plain text", 5);
    expect(afmCompletionSource(cx)).toBeNull();
  });

  it("returns full catalogue when explicit at empty position", () => {
    const cx = contextAt("", 0, /* explicit */ true);
    const result = afmCompletionSource(cx) as CompletionResult;
    expect(result).not.toBeNull();
    expect(result.options.length).toBeGreaterThan(5);
  });

  it("offers slugs after ［＃ (full-width)", () => {
    const text = "前置き［＃";
    const cx = contextAt(text, text.length);
    const result = afmCompletionSource(cx) as CompletionResult;
    expect(result).not.toBeNull();
    expect(result.options.some((o) => o.label === "改ページ")).toBe(true);
  });

  it("offers slugs after [# (half-width emmet)", () => {
    const text = "[#";
    const cx = contextAt(text, text.length);
    const result = afmCompletionSource(cx) as CompletionResult;
    expect(result).not.toBeNull();
    expect(result.options.length).toBeGreaterThan(0);
  });

  it("filters slugs by partial payload typed after the trigger", () => {
    const text = "［＃改";
    const cx = contextAt(text, text.length);
    const result = afmCompletionSource(cx) as CompletionResult;
    expect(result).not.toBeNull();
    // 改ページ / 改丁 / 改見開き — all contain 改.
    const labels = result.options.map((o) => o.label);
    expect(labels).toContain("改ページ");
    expect(labels).toContain("改丁");
  });

  it("returns null when the partial query matches no slug", () => {
    const text = "［＃zzz-no-such-slug";
    const cx = contextAt(text, text.length);
    expect(afmCompletionSource(cx)).toBeNull();
  });

  it("ranges from the [# / ［＃ trigger to the cursor", () => {
    const text = "abc［＃改";
    const cx = contextAt(text, text.length);
    const result = afmCompletionSource(cx) as CompletionResult;
    expect(result).not.toBeNull();
    expect(result.from).toBe("abc".length);
    expect(result.to).toBe(text.length);
  });
});

describe("createAfmCompletion", () => {
  it("returns a CM6 extension", () => {
    const ext = createAfmCompletion();
    expect(ext).toBeDefined();
  });
});

describe("completion apply()", () => {
  it("dispatches a transaction that replaces the trigger with ［＃<slug>］", () => {
    const cx = contextAt("［＃改", 3);
    const result = afmCompletionSource(cx) as CompletionResult;
    const opt = result.options.find((o) => o.label === "改ページ");
    expect(opt?.apply).toBeDefined();
    interface Captured {
      from: number;
      to: number;
      insert: string;
    }
    let captured: Captured | null = null;
    // biome-ignore lint/suspicious/noExplicitAny: deliberate stub of CM6 EditorView for the apply callback.
    const fakeView: any = {
      dispatch(tx: { changes: Captured }) {
        captured = tx.changes;
      },
    };
    if (opt !== undefined && typeof opt.apply === "function") {
      // biome-ignore lint/suspicious/noExplicitAny: same — apply's view parameter has a complex CM6 type.
      (opt.apply as any)(fakeView, opt, result.from, result.to);
    }
    expect(captured).not.toBeNull();
    const c = captured as unknown as Captured | null;
    expect(c?.insert).toBe("［＃改ページ］");
    expect(c?.from).toBe(0);
    expect(c?.to).toBe(3);
  });
});
