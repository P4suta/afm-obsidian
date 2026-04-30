import { describe, expect, it } from "vitest";
import { MainThreadFallbackEngine } from "../worker/main-thread-bridge";
import { createInlinePostprocessor } from "./inline-postprocessor";

const makeCtx = () =>
  ({
    docId: "doc",
    sourcePath: "n.md",
    frontmatter: null,
    addChild: () => {},
    getSectionInfo: () => null,
  }) as const;

const ctx = makeCtx() as Parameters<ReturnType<typeof createInlinePostprocessor>>[1];

describe("createInlinePostprocessor", () => {
  it("renders explicit ruby into a paragraph text node", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: true });
    const root = document.createElement("div");
    const p = document.createElement("p");
    p.appendChild(document.createTextNode("これは｜漢字《かんじ》です"));
    root.appendChild(p);
    await processor(root, ctx);
    expect(p.querySelector("ruby")).not.toBeNull();
  });

  it("is a no-op when disabled", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: false });
    const root = document.createElement("div");
    const p = document.createElement("p");
    p.textContent = "｜漢字《かんじ》";
    root.appendChild(p);
    await processor(root, ctx);
    expect(p.querySelector("ruby")).toBeNull();
  });

  it("skips text nodes with no sentinel", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: true });
    const root = document.createElement("div");
    const p = document.createElement("p");
    p.textContent = "hello world without any sentinels";
    root.appendChild(p);
    const before = p.outerHTML;
    await processor(root, ctx);
    expect(p.outerHTML).toBe(before);
  });

  it("walks multiple candidate blocks (paragraphs, list items, headings, table cells)", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: true });
    const root = document.createElement("div");
    const tags = ["p", "li", "blockquote", "h1", "h2", "td", "th"] as const;
    for (const tag of tags) {
      const el = document.createElement(tag);
      el.textContent = `｜x《y》 in <${tag}>`;
      root.appendChild(el);
    }
    await processor(root, ctx);
    for (const tag of tags) {
      const el = root.querySelector(tag);
      expect(el?.querySelector("ruby")).not.toBeNull();
    }
  });

  it("treats the root itself as a candidate when it matches the selector", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: true });
    const p = document.createElement("p");
    p.textContent = "｜漢《よ》";
    await processor(p, ctx);
    expect(p.querySelector("ruby")).not.toBeNull();
  });

  it("hits the cache on identical text node content (idempotent re-render)", async () => {
    const engine = new MainThreadFallbackEngine();
    const processor = createInlinePostprocessor(engine, { enabled: true });
    const root = document.createElement("div");
    for (let i = 0; i < 3; i++) {
      const p = document.createElement("p");
      p.textContent = "｜漢《よ》";
      root.appendChild(p);
    }
    await processor(root, ctx);
    expect(root.querySelectorAll("ruby")).toHaveLength(3);
  });
});
