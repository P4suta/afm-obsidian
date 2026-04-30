// Linter tests: drive `afmLinterSource` (the pure function) with a
// minimal view-shape stub. This dodges the CM6 EditorView's DOM
// requirement entirely and keeps the test boundary tight around the
// projection logic — the CM6 `linter()` wrapper is well-trodden
// upstream code that doesn't need our coverage.

import type { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import type { AfmEngine, RenderResult } from "../worker/main-thread-bridge";
import { afmLinterSource, createAfmLinter } from "./lint-extension";

function viewWithDoc(doc: string): EditorView {
  // afmLinterSource only reads `view.state.doc.toString()`. We
  // synthesise a minimal stub that satisfies that one property.
  return {
    state: {
      doc: {
        toString: () => doc,
      },
    },
  } as unknown as EditorView;
}

function engineWithDiagnostics(
  diagnostics: ReadonlyArray<{
    level: string;
    message: string;
    range?: { from: number; to: number };
  }>,
): AfmEngine {
  return {
    async renderAfm(): Promise<RenderResult> {
      const html = {} as unknown as DocumentFragment;
      return { ir: { blocks: [], diagnostics: [] }, html, diagnostics };
    },
    async renderAozoraOnly(): Promise<RenderResult> {
      const html = {} as unknown as DocumentFragment;
      return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
    },
    dispose() {},
  };
}

describe("afmLinterSource", () => {
  it("returns no diagnostics when disabled", async () => {
    const source = afmLinterSource(
      engineWithDiagnostics([{ level: "warn", message: "x", range: { from: 0, to: 1 } }]),
      { enabled: false },
    );
    expect(await source(viewWithDoc("abc"))).toEqual([]);
  });

  it("maps engine diagnostics with ranges to CM6 diagnostics", async () => {
    const source = afmLinterSource(
      engineWithDiagnostics([
        { level: "error", message: "boom", range: { from: 0, to: 3 } },
        { level: "warn", message: "soft", range: { from: 3, to: 4 } },
        { level: "info", message: "fyi", range: { from: 0, to: 1 } },
      ]),
      { enabled: true },
    );
    const ds = await source(viewWithDoc("hello"));
    const sevs = ds.map((d) => d.severity).sort();
    expect(sevs).toEqual(["error", "info", "warning"]);
  });

  it("filters out diagnostics without a range", async () => {
    const source = afmLinterSource(
      engineWithDiagnostics([
        { level: "warn", message: "no range" },
        { level: "warn", message: "ok", range: { from: 0, to: 1 } },
      ]),
      { enabled: true },
    );
    const ds = await source(viewWithDoc("x"));
    expect(ds).toHaveLength(1);
    expect(ds[0]?.message).toBe("ok");
  });

  it("returns empty when the engine throws", async () => {
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        throw new Error("engine down");
      },
      async renderAozoraOnly(): Promise<RenderResult> {
        const html = {} as unknown as DocumentFragment;
        return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
      },
      dispose() {},
    };
    const source = afmLinterSource(engine, { enabled: true });
    expect(await source(viewWithDoc("x"))).toEqual([]);
  });

  it("treats unknown severity strings as info", async () => {
    const source = afmLinterSource(
      engineWithDiagnostics([{ level: "weird", message: "huh", range: { from: 0, to: 1 } }]),
      { enabled: true },
    );
    const ds = await source(viewWithDoc("x"));
    expect(ds[0]?.severity).toBe("info");
  });

  it("filters diagnostics whose range is malformed (non-numeric from/to)", async () => {
    const source = afmLinterSource(
      engineWithDiagnostics([
        // biome-ignore lint/suspicious/noExplicitAny: deliberate bad shape for filter coverage.
        { level: "warn", message: "bad", range: { from: "x" as any, to: 1 } },
      ]),
      { enabled: true },
    );
    expect(await source(viewWithDoc("x"))).toEqual([]);
  });
});

describe("createAfmLinter", () => {
  it("returns a CM6 Extension", () => {
    const ext = createAfmLinter(engineWithDiagnostics([]), { enabled: true });
    // CM6 extensions are opaque values (FacetProvider | StateField | ...).
    // We only assert non-null since the internal `linter()` wrapper is
    // upstream, well-tested code.
    expect(ext).toBeDefined();
  });
});
