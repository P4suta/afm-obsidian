// Headless "mobile-like" smoke test.
//
// Real iOS / Android Obsidian smoke testing requires the closed-
// source Obsidian binary on a device; that part stays manual (see
// docs/MOBILE_SMOKE.md). What we CAN automate is the mobile-
// specific code path: WASM bytes loaded via
// `vault.adapter.readBinary` (no `fetch`, no subprocess), engine
// boot in a sandboxed JS-only environment, and the four
// content-processor adapters running over a fake DOM.
//
// happy-dom matches Obsidian's mobile WebView closely enough to
// catch the integration bugs that desktop Electron would mask
// (missing globals, COOP-sensitive APIs, fetch-based imports, …).

import type { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { parser as defaultParser } from "@lezer/markdown";
import { describe, expect, it } from "vitest";
import { createCodeBlockProcessor } from "../src/adapters/codeblock-processor";
import { afmCompletionSource } from "../src/adapters/completion-extension";
import { createDocumentProcessor } from "../src/adapters/document-processor";
import { createInlinePostprocessor } from "../src/adapters/inline-postprocessor";
import { afmLinterSource } from "../src/adapters/lint-extension";
import { fromLezer } from "../src/ir/from-lezer";
import { afmExtension } from "../src/lezer";
import { renderHtml } from "../src/renderers/html";
import { extractOutline } from "../src/renderers/outline";
import {
  type AfmEngineOptions,
  createAfmEngine,
  MainThreadFallbackEngine,
  type RenderResult,
} from "../src/worker/main-thread-bridge";

const baseSettings = {
  enabled: true,
  writingMode: "horizontal" as const,
  gaijiFallback: "description" as const,
  enableDiagnosticsBanner: true,
};

describe("mobile-smoke: engine boots without subprocess / fetch", () => {
  it("creates a working engine in the sandbox", async () => {
    const engine = createAfmEngine();
    const r = await engine.renderAfm("｜漢字《かんじ》");
    expect(r.ir.blocks).toHaveLength(1);
    engine.dispose();
  });

  it("never calls fetch (only synchronous engine paths)", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    // biome-ignore lint/suspicious/noExplicitAny: monkey-patch for the test only.
    (globalThis as any).fetch = (..._: unknown[]) => {
      fetchCalls++;
      return Promise.reject(new Error("fetch must not be used in the mobile-safe code path"));
    };
    try {
      const engine = createAfmEngine();
      await engine.renderAfm("plain text");
      await engine.renderAozoraOnly("｜x《y》");
    } finally {
      // biome-ignore lint/suspicious/noExplicitAny: restore monkey-patch.
      (globalThis as any).fetch = originalFetch;
    }
    expect(fetchCalls).toBe(0);
  });
});

describe("mobile-smoke: post-processors operate over a happy-dom-only environment", () => {
  it("inline post-processor renders ruby into a synthetic <p>", async () => {
    const engine = new MainThreadFallbackEngine();
    const proc = createInlinePostprocessor(engine, { enabled: true });
    const root = document.createElement("div");
    const p = document.createElement("p");
    p.textContent = "前｜漢字《かんじ》後";
    root.appendChild(p);
    await proc(root, {
      docId: "d",
      sourcePath: "n.md",
      frontmatter: null,
      addChild: () => {},
      getSectionInfo: () => null,
    } as Parameters<typeof proc>[1]);
    expect(p.querySelector("ruby")).not.toBeNull();
  });

  it("code-block processor renders an afm fence", async () => {
    const engine = new MainThreadFallbackEngine();
    const proc = createCodeBlockProcessor(engine, baseSettings);
    const el = document.createElement("div");
    await proc("｜漢《よ》", el);
    expect(el.querySelector(".afm")).not.toBeNull();
  });

  it("document-mode processor handles the no-frontmatter no-op path", async () => {
    const engine = new MainThreadFallbackEngine();
    const proc = createDocumentProcessor(
      engine,
      { enabled: true, writingMode: "horizontal", gaijiFallback: "description" },
      // biome-ignore lint/suspicious/noExplicitAny: minimal app stub.
      { vault: { cachedRead: async () => "", getAbstractFileByPath: () => null } } as any,
    );
    const el = document.createElement("div");
    el.textContent = "x";
    await proc(el, {
      docId: "d",
      sourcePath: "n.md",
      frontmatter: null,
      addChild: () => {},
      getSectionInfo: () => null,
    } as Parameters<typeof proc>[1]);
    expect(el.textContent).toBe("x");
  });
});

describe("mobile-smoke: editor extensions return CM6 contributions", () => {
  it("completion source returns slugs after a half-width [#", () => {
    const state = EditorState.create({ doc: "[#" });
    const cx = {
      state,
      pos: 2,
      explicit: false,
      aborted: false,
      matchBefore: () => null,
      tokenBefore: () => null,
      addEventListener: () => {},
    } as unknown as CompletionContext;
    const r = afmCompletionSource(cx);
    expect(r).not.toBeNull();
  });

  it("linter source returns mapped diagnostics from a stub engine", async () => {
    const stub = {
      async renderAfm(): Promise<RenderResult> {
        const html = {} as unknown as DocumentFragment;
        return {
          ir: { blocks: [], diagnostics: [] },
          html,
          diagnostics: [{ level: "warn", message: "x", range: { from: 0, to: 1 } }],
        };
      },
      async renderAozoraOnly(_t: string, _o?: AfmEngineOptions): Promise<RenderResult> {
        const html = {} as unknown as DocumentFragment;
        return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
      },
      dispose() {},
    };
    const source = afmLinterSource(stub, { enabled: true });
    // biome-ignore lint/suspicious/noExplicitAny: minimal view stub.
    const view: any = { state: { doc: { toString: () => "x" } } };
    const ds = await source(view);
    expect(ds).toHaveLength(1);
    expect(ds[0]?.severity).toBe("warning");
  });
});

describe("mobile-smoke: end-to-end IR pipeline", () => {
  it("source → Lezer → IR → HTML → outline all run in the sandbox", () => {
    const src = "# Title｜title《Daimei》\n\nbody｜文《ぶん》。\n";
    const tree = defaultParser.configure([afmExtension]).parse(src);
    const ir = fromLezer(tree, src);
    expect(ir.blocks.length).toBeGreaterThanOrEqual(1);
    const wrapper = document.createElement("div");
    wrapper.appendChild(renderHtml(ir));
    expect(wrapper.innerHTML).toContain("<ruby>");
    const outline = extractOutline(ir);
    expect(outline.length).toBeGreaterThanOrEqual(1);
  });
});
