import { describe, expect, it } from "vitest";
import { AbortError } from "../foundations/cancellation";
import { createAfmEngine, MainThreadFallbackEngine } from "./main-thread-bridge";

describe("MainThreadFallbackEngine", () => {
  it("renders a paragraph with explicit ruby", async () => {
    const engine = new MainThreadFallbackEngine();
    const { ir, html, diagnostics } = await engine.renderAfm("｜漢字《かんじ》");
    expect(ir.blocks).toHaveLength(1);
    expect(ir.diagnostics).toEqual([]);
    expect(diagnostics).toEqual([]);
    const wrapper = document.createElement("div");
    wrapper.appendChild(html);
    expect(wrapper.innerHTML).toContain("<ruby>");
  });

  it("renders aozora-only mode without markdown structure", async () => {
    const engine = new MainThreadFallbackEngine();
    const { ir } = await engine.renderAozoraOnly("a｜漢《よ》b");
    expect(ir.blocks).toHaveLength(1);
  });

  it("normalises newlines in aozora-only mode (treated as a single paragraph)", async () => {
    const engine = new MainThreadFallbackEngine();
    const { ir } = await engine.renderAozoraOnly("line1\nline2");
    expect(ir.blocks).toHaveLength(1);
  });

  it("rejects with AbortError when the signal is already aborted", async () => {
    const engine = new MainThreadFallbackEngine();
    const c = new AbortController();
    c.abort(new Error("pre"));
    await expect(engine.renderAfm("x", { signal: c.signal })).rejects.toBeInstanceOf(AbortError);
  });

  it("forwards AbortSignal through renderAozoraOnly", async () => {
    const engine = new MainThreadFallbackEngine();
    const c = new AbortController();
    c.abort(new Error("pre"));
    await expect(engine.renderAozoraOnly("x", { signal: c.signal })).rejects.toBeInstanceOf(
      AbortError,
    );
  });

  it("dispose is idempotent", () => {
    const engine = new MainThreadFallbackEngine();
    engine.dispose();
    engine.dispose();
  });
});

describe("createAfmEngine", () => {
  it("returns a working engine", async () => {
    const e = createAfmEngine();
    const r = await e.renderAfm("hello");
    expect(r.ir.blocks).toHaveLength(1);
    e.dispose();
  });
});
