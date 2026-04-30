// Engine bridge — the single entry point that adapters call.
//
// Two implementations are wired in here:
//
//   1. **WasmWorkerEngine** (preferred when available): hosts
//      afm-wasm in a dedicated Worker, talks via the RPC protocol in
//      `protocol.ts`. Used for full afm rendering (markdown + GFM +
//      aozora) once `afm.wasm` is bundled.
//
//   2. **MainThreadFallbackEngine** (always available): runs the
//      Lezer-based afm extension in-process, projects the parse
//      tree to IR, renders to HTML / decorations on demand. Covers
//      the inline-only path (most Obsidian notes) without any WASM.
//      Currently the *only* implementation while Stage 0 (afm-wasm
//      crate) is pending.
//
// The bridge picks whichever the runtime can support and exposes a
// single `AfmEngine` interface. Adapters never see the choice.
//
// Cancellation
// ------------
// Every async public method takes an optional `AbortSignal` and
// races the underlying work against it via `withSignal`. The bridge
// guarantees that:
//   * If the signal aborts before the call, the promise rejects
//     with `AbortError` synchronously (no work started).
//   * If the signal aborts during the call, the promise rejects
//     with `AbortError`; the in-flight Worker request is sent an
//     `abort` message so its response is dropped.
//
// True mid-WASM-call interruption requires either
// SharedArrayBuffer or Asyncify; both are deferred to v0.2 (see
// docs/adr/0009-cooperative-wasm-cancellation.md). For v0.1 the
// bridge offers per-render cancellation: stale results are
// discarded but the WASM continues to run to completion.

import { parser as defaultParser } from "@lezer/markdown";
import { withSignal } from "../foundations/cancellation";
import { fromLezer } from "../ir/from-lezer";
import type { IRDocument } from "../ir/types";
import { afmExtension } from "../lezer";
import { renderHtml } from "../renderers/html";

export interface RenderResult {
  readonly ir: IRDocument;
  readonly html: DocumentFragment;
  readonly diagnostics: ReadonlyArray<{ readonly level: string; readonly message: string }>;
}

export interface AfmEngineOptions {
  readonly aozoraEnabled?: boolean;
  readonly sourceLineAnchors?: boolean;
  readonly signal?: AbortSignal;
}

export interface AfmEngine {
  /** Render a full document (markdown + GFM + aozora). */
  renderAfm(source: string, options?: AfmEngineOptions): Promise<RenderResult>;
  /** Render aozora-only inline text (no markdown re-parse). */
  renderAozoraOnly(text: string, options?: AfmEngineOptions): Promise<RenderResult>;
  /** Release any resources held (Worker termination, cache flush). */
  dispose(): void;
}

/**
 * Lezer-driven main-thread engine. Sufficient for inline-only
 * rendering and as a fallback when the WASM bundle isn't available.
 * `renderAfm` and `renderAozoraOnly` use the same Lezer pipeline;
 * the only difference is whether markdown structure (paragraph,
 * heading) is preserved or treated as a single inline run.
 */
export class MainThreadFallbackEngine implements AfmEngine {
  readonly #parser = defaultParser.configure([afmExtension]);

  async renderAfm(source: string, options?: AfmEngineOptions): Promise<RenderResult> {
    return withSignal(options?.signal, async () => {
      const tree = this.#parser.parse(source);
      const ir = fromLezer(tree, source);
      const html = renderHtml(ir);
      return { ir, html, diagnostics: [] };
    });
  }

  async renderAozoraOnly(text: string, options?: AfmEngineOptions): Promise<RenderResult> {
    // Strip-newlines normalisation so the markdown parser treats the
    // input as a single paragraph (the inline post-processor calls
    // this with text-node content from already-rendered DOM).
    const sanitised = text.replace(/\n/g, " ");
    return this.renderAfm(sanitised, options);
  }

  dispose(): void {
    // No-op for the fallback engine — no Worker, no cache.
  }
}

/**
 * Pick the best engine available at runtime. Currently always
 * returns the main-thread fallback; once afm-wasm is bundled,
 * extend this with a probe-and-spawn for `WasmWorkerEngine`.
 */
export function createAfmEngine(): AfmEngine {
  return new MainThreadFallbackEngine();
}
