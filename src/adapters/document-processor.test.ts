import type { App, MarkdownPostProcessorContext, TFile } from "obsidian";
import { describe, expect, it } from "vitest";
import {
  type AfmEngine,
  MainThreadFallbackEngine,
  type RenderResult,
} from "../worker/main-thread-bridge";
import { createDocumentProcessor } from "./document-processor";

const baseSettings = {
  enabled: true,
  writingMode: "horizontal" as const,
  gaijiFallback: "description" as const,
};

function makeApp(reads: Record<string, string>): App {
  const files: Record<string, TFile> = {};
  for (const path of Object.keys(reads)) {
    files[path] = {
      path,
      name: path.split("/").pop() ?? path,
      extension: "md",
      stat: { mtime: 0, ctime: 0, size: reads[path]?.length ?? 0 },
    } as unknown as TFile;
  }
  // The document processor only touches `app.vault.{cachedRead,
  // getAbstractFileByPath}`. Cast through unknown so the test stub
  // doesn't need to mirror Obsidian's full Workspace surface.
  return {
    vault: {
      adapter: {
        async readBinary() {
          return new ArrayBuffer(0);
        },
        async exists() {
          return true;
        },
      },
      cachedRead: async (file: TFile): Promise<string> => reads[file.path] ?? "",
      getAbstractFileByPath: (p: string): TFile | null => files[p] ?? null,
      on: () => ({ detach: () => {} }),
      off: () => {},
    },
    workspace: { iterateAllLeaves: () => {} },
  } as unknown as App;
}

function makeCtx(
  sourcePath: string,
  frontmatter: Record<string, unknown> | null,
  sectionInfo: { lineStart: number; lineEnd: number; text: string } | null = null,
): MarkdownPostProcessorContext {
  return {
    docId: "doc",
    sourcePath,
    frontmatter,
    addChild: () => {},
    getSectionInfo: () => sectionInfo,
  } as MarkdownPostProcessorContext;
}

describe("createDocumentProcessor", () => {
  it("is a no-op when disabled", async () => {
    const engine = new MainThreadFallbackEngine();
    const app = makeApp({ "n.md": "# title" });
    const proc = createDocumentProcessor(engine, { ...baseSettings, enabled: false }, app);
    const el = document.createElement("div");
    el.textContent = "preserve me";
    await proc(el, makeCtx("n.md", { afm: true }));
    expect(el.textContent).toBe("preserve me");
  });

  it("is a no-op when frontmatter doesn't have afm:true", async () => {
    const engine = new MainThreadFallbackEngine();
    const app = makeApp({ "n.md": "# title" });
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "x";
    await proc(el, makeCtx("n.md", { other: "value" }));
    expect(el.textContent).toBe("x");
  });

  it("is a no-op when frontmatter is null/undefined", async () => {
    const engine = new MainThreadFallbackEngine();
    const app = makeApp({ "n.md": "# title" });
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "x";
    await proc(el, makeCtx("n.md", null));
    expect(el.textContent).toBe("x");
  });

  it("is a no-op when sourcePath is empty", async () => {
    const engine = new MainThreadFallbackEngine();
    const app = makeApp({});
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "x";
    await proc(el, makeCtx("", { afm: true }));
    expect(el.textContent).toBe("x");
  });

  it("is a no-op when the file is not findable", async () => {
    const engine = new MainThreadFallbackEngine();
    const app = makeApp({ "other.md": "" }); // n.md not in map → null
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "x";
    await proc(el, makeCtx("n.md", { afm: true }));
    expect(el.textContent).toBe("x");
  });

  it("renders the document and replaces el children when section info matches", async () => {
    // Custom engine that emits a top-level paragraph with a known data-afm-source-line.
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        const html = document.createDocumentFragment();
        const p = document.createElement("p");
        p.setAttribute("data-afm-source-line", "1");
        p.textContent = "rendered-content";
        html.appendChild(p);
        return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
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
    const app = makeApp({ "n.md": "# title" });
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "should be replaced";
    await proc(el, makeCtx("n.md", { afm: true }, { lineStart: 1, lineEnd: 1, text: "# title" }));
    expect(el.textContent).toContain("rendered-content");
    expect(el.textContent).not.toContain("should be replaced");
  });

  it("returns silently when no element matches the requested line", async () => {
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        const html = document.createDocumentFragment();
        const p = document.createElement("p");
        p.setAttribute("data-afm-source-line", "5");
        p.textContent = "line5";
        html.appendChild(p);
        return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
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
    const app = makeApp({ "n.md": "x" });
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    el.textContent = "untouched";
    await proc(el, makeCtx("n.md", { afm: true }, { lineStart: 999, lineEnd: 999, text: "" }));
    expect(el.textContent).toBe("untouched");
  });

  it("groups multiple elements that share a line into the slice", async () => {
    const engine: AfmEngine = {
      async renderAfm(): Promise<RenderResult> {
        const html = document.createDocumentFragment();
        for (const tag of ["h1", "p"]) {
          const e = document.createElement(tag);
          e.setAttribute("data-afm-source-line", "0");
          e.textContent = tag;
          html.appendChild(e);
        }
        return { ir: { blocks: [], diagnostics: [] }, html, diagnostics: [] };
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
    const app = makeApp({ "n.md": "" });
    const proc = createDocumentProcessor(engine, baseSettings, app);
    const el = document.createElement("div");
    await proc(el, makeCtx("n.md", { afm: true }, { lineStart: 0, lineEnd: 0, text: "" }));
    expect(el.querySelectorAll("h1, p").length).toBe(2);
  });
});
