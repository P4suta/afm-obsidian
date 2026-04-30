// CodeMirror 6 linter that surfaces afm parser diagnostics in the
// gutter and on hover. Each diagnostic carries a source range from
// the IR; we project it to the linter's `Diagnostic` interface.
//
// The linter is debounced (CodeMirror's built-in `delay`) so it
// runs at most once per quiet period. While afm-wasm isn't bundled,
// the diagnostics list will always be empty (the main-thread
// fallback engine doesn't surface any). The linter is still
// installed unconditionally so the wiring is in place for the day
// the WASM lands.
//
// Architecture note
// -----------------
// The lint *source* — the pure function that asks the engine for
// diagnostics and projects them — is exported separately from the
// CM6 `Extension` it gets wrapped into. Tests drive the source
// directly with a synthesised view-shape; CM6 wraps it through
// `linter()` only for the production code path.

import { type Diagnostic, linter } from "@codemirror/lint";
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { AfmEngine } from "../worker/main-thread-bridge";

export interface LintSettings {
  readonly enabled: boolean;
}

const DEBOUNCE_MS = 300;

/**
 * The pure linter source: takes an editor view (only its state.doc
 * is read), asks the engine for diagnostics, and returns the CM6-
 * shaped projection. Exported for unit tests; production code uses
 * `createAfmLinter` which wraps this in `linter()` for debouncing.
 */
export function afmLinterSource(
  engine: AfmEngine,
  settings: LintSettings,
): (view: EditorView) => Promise<readonly Diagnostic[]> {
  return async (view) => {
    if (!settings.enabled) {
      return [];
    }
    const source = view.state.doc.toString();
    try {
      const { diagnostics } = await engine.renderAfm(source);
      return diagnostics.filter(hasRange).map((d) => ({
        from: d.range.from,
        to: d.range.to,
        severity: severityFor(d.level),
        message: d.message,
      }));
    } catch {
      return [];
    }
  };
}

export function createAfmLinter(engine: AfmEngine, settings: LintSettings): Extension {
  return linter(afmLinterSource(engine, settings), { delay: DEBOUNCE_MS });
}

interface DiagnosticWithRange {
  readonly level: string;
  readonly message: string;
  readonly range: { readonly from: number; readonly to: number };
}

function hasRange(d: {
  readonly level: string;
  readonly message: string;
}): d is DiagnosticWithRange {
  const candidate = (d as Record<string, unknown>).range;
  return (
    candidate !== undefined &&
    candidate !== null &&
    typeof (candidate as { from?: unknown }).from === "number" &&
    typeof (candidate as { to?: unknown }).to === "number"
  );
}

function severityFor(level: string): Diagnostic["severity"] {
  switch (level) {
    case "error":
      return "error";
    case "warn":
      return "warning";
    default:
      return "info";
  }
}
