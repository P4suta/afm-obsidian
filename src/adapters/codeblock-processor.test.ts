import { describe, expect, it } from "vitest";
import {
  type AfmEngine,
  type AfmEngineOptions,
  MainThreadFallbackEngine,
  type RenderResult,
} from "../worker/main-thread-bridge";
import { createCodeBlockProcessor } from "./codeblock-processor";

const baseSettings = {
  enabled: true,
  writingMode: "horizontal" as const,
  gaijiFallback: "description" as const,
  enableDiagnosticsBanner: true,
};

describe("createCodeBlockProcessor", () => {
  it("renders source into a container with the horizontal modifier class", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createCodeBlockProcessor(engine, baseSettings);
    const el = document.createElement("div");
    await processor("｜漢字《かんじ》", el);
    const container = el.querySelector(".afm");
    expect(container).not.toBeNull();
    expect(container?.classList.contains("afm--horizontal")).toBe(true);
  });

  it("applies the vertical modifier class when writingMode='vertical'", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createCodeBlockProcessor(engine, {
      ...baseSettings,
      writingMode: "vertical",
    });
    const el = document.createElement("div");
    await processor("hello", el);
    expect(el.querySelector(".afm--vertical")).not.toBeNull();
  });

  it("sets data-afm-gaiji-mode from settings", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createCodeBlockProcessor(engine, {
      ...baseSettings,
      gaijiFallback: "image",
    });
    const el = document.createElement("div");
    await processor("text", el);
    expect(el.querySelector('[data-afm-gaiji-mode="image"]')).not.toBeNull();
  });

  it("appends only plain source when disabled", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createCodeBlockProcessor(engine, { ...baseSettings, enabled: false });
    const el = document.createElement("div");
    await processor("raw text", el);
    expect(el.textContent).toContain("raw text");
    expect(el.querySelector(".afm")).toBeNull();
  });

  it("renders a diagnostics banner when diagnostics are present", async () => {
    const engine: AfmEngine = {
      async renderAfm(_source: string, _options?: AfmEngineOptions): Promise<RenderResult> {
        const fragment = document.createDocumentFragment();
        const p = document.createElement("p");
        p.textContent = "rendered";
        fragment.appendChild(p);
        return {
          ir: { blocks: [], diagnostics: [] },
          html: fragment,
          diagnostics: [{ level: "warn", message: "deprecated" }],
        };
      },
      async renderAozoraOnly() {
        return {
          ir: { blocks: [], diagnostics: [] },
          html: document.createDocumentFragment(),
          diagnostics: [],
        };
      },
      dispose() {},
    };
    const processor = createCodeBlockProcessor(engine, baseSettings);
    const el = document.createElement("div");
    await processor("source", el);
    expect(el.querySelector("details.afm-diagnostics")).not.toBeNull();
    expect(el.textContent).toContain("deprecated");
  });

  it("falls back to <pre> when the engine throws", async () => {
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        throw new Error("boom");
      },
      async renderAozoraOnly() {
        return {
          ir: { blocks: [], diagnostics: [] },
          html: document.createDocumentFragment(),
          diagnostics: [],
        };
      },
      dispose() {},
    };
    const processor = createCodeBlockProcessor(engine, baseSettings);
    const el = document.createElement("div");
    await processor("the source", el);
    expect(el.querySelector("pre.afm--fallback")).not.toBeNull();
    expect(el.textContent).toContain("the source");
    expect(el.textContent).toContain("boom");
  });

  it("skips the diagnostics banner when disabled", async () => {
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        return {
          ir: { blocks: [], diagnostics: [] },
          html: document.createDocumentFragment(),
          diagnostics: [{ level: "info", message: "x" }],
        };
      },
      async renderAozoraOnly() {
        return {
          ir: { blocks: [], diagnostics: [] },
          html: document.createDocumentFragment(),
          diagnostics: [],
        };
      },
      dispose() {},
    };
    const processor = createCodeBlockProcessor(engine, {
      ...baseSettings,
      enableDiagnosticsBanner: false,
    });
    const el = document.createElement("div");
    await processor("x", el);
    expect(el.querySelector("details.afm-diagnostics")).toBeNull();
  });
});
