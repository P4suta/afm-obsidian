// Fenced ```afm code-block processor.
//
// Registered via `plugin.registerMarkdownCodeBlockProcessor("afm",
// fn)`, this adapter receives the block's source text directly
// (Obsidian doesn't pre-parse the inside of a fenced block) and
// renders it through the full afm pipeline. The output replaces the
// default `<pre><code>` rendering with an `<div class="afm
// afm--{horizontal|vertical}">` container that hosts the rendered
// fragment.
//
// Failure mode: if the engine throws, fall back to the original
// `<pre>` rendering with a small warning banner so the author can
// see their source while the issue is diagnosed.

import type { AFM_DATA_ATTRS as DataAttrs } from "../foundations/classes";
import { AFM_DATA_ATTRS, AFM_WRAPPER } from "../foundations/classes";
import type { AfmEngine } from "../worker/main-thread-bridge";

interface Settings {
  readonly enabled: boolean;
  readonly writingMode: "horizontal" | "vertical";
  readonly gaijiFallback: "image" | "description" | "codepoint";
  readonly enableDiagnosticsBanner: boolean;
}

export type AfmCodeBlockProcessor = (source: string, el: HTMLElement) => Promise<void>;

export function createCodeBlockProcessor(
  engine: AfmEngine,
  settings: Settings,
): AfmCodeBlockProcessor {
  return async (source, el) => {
    if (!settings.enabled) {
      el.appendChild(document.createTextNode(source));
      return;
    }
    const container = document.createElement("div");
    container.className = `${AFM_WRAPPER.container} ${
      settings.writingMode === "vertical"
        ? AFM_WRAPPER.modifierVertical
        : AFM_WRAPPER.modifierHorizontal
    }`;
    container.setAttribute(
      AFM_DATA_ATTRS.gaijiMode satisfies (typeof DataAttrs)["gaijiMode"],
      settings.gaijiFallback,
    );
    el.appendChild(container);

    try {
      const { html, diagnostics } = await engine.renderAfm(source);
      container.appendChild(html);
      if (settings.enableDiagnosticsBanner && diagnostics.length > 0) {
        container.appendChild(buildDiagnosticsBanner(diagnostics));
      }
    } catch (err) {
      const fallback = document.createElement("pre");
      fallback.className = AFM_WRAPPER.fallback;
      fallback.appendChild(document.createTextNode(source));
      container.appendChild(fallback);
      const banner = document.createElement("div");
      banner.className = AFM_WRAPPER.diagnosticsBanner;
      banner.appendChild(document.createTextNode(`afm render error: ${(err as Error).message}`));
      container.appendChild(banner);
    }
  };
}

function buildDiagnosticsBanner(
  diagnostics: ReadonlyArray<{ readonly level: string; readonly message: string }>,
): HTMLElement {
  const banner = document.createElement("details");
  banner.className = AFM_WRAPPER.diagnosticsBanner;
  const summary = document.createElement("summary");
  summary.appendChild(document.createTextNode(`afm: ${diagnostics.length} diagnostic(s)`));
  banner.appendChild(summary);
  const list = document.createElement("ul");
  for (const d of diagnostics) {
    const li = document.createElement("li");
    li.appendChild(document.createTextNode(`[${d.level}] ${d.message}`));
    list.appendChild(li);
  }
  banner.appendChild(list);
  return banner;
}
