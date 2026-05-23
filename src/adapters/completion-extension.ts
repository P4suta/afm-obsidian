// CodeMirror 6 autocomplete adapter for afm slug completion.
//
// Two trigger contexts are handled:
//
//   1. Inside an open ［＃ annotation: the user has typed
//      ［＃ followed by partial text. We offer the full slug
//      catalogue filtered by what they've typed so far.
//
//   2. Half-width emmet at line start or after whitespace: the user
//      types `[#` (half-width) and we expand it to ［＃｜｜］ with
//      the slug picker open. Same UX as VS Code's aozora-tools
//      half-width emmet (ADR-0004 of aozora-tools).
//
// Implementation: a single `CompletionSource` registered via
// `autocompletion({ override: [afmCompletionSource] })`.

import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import type { Extension } from "@codemirror/state";
import { AFM_SLUGS, type AfmSlug, filterSlugs } from "../foundations/slugs";

/** Trigger when the user has typed ［＃ (full-width). Returns the
 *  start position of the trigger so the completion can replace the
 *  whole annotation when applied. */
function annotationContext(cx: CompletionContext): {
  from: number;
  query: string;
  hasOpenBracket: boolean;
} | null {
  const lineStart = cx.state.doc.lineAt(cx.pos).from;
  const before = cx.state.sliceDoc(Math.max(lineStart, cx.pos - 64), cx.pos);
  // Match either full-width `［＃` or half-width `[#` at the start of
  // the trigger window. Capture trailing partial-payload chars.
  const fullMatch = /([［[])([＃#])([^］\]\n]*)$/.exec(before);
  if (fullMatch === null) {
    return null;
  }
  const matchedLen = fullMatch[0].length;
  const partial = fullMatch[3] ?? "";
  return {
    from: cx.pos - matchedLen,
    query: partial,
    hasOpenBracket: true,
  };
}

function slugToCompletion(slug: AfmSlug, ctx: { from: number }): Completion {
  return {
    label: slug.slug,
    detail: slug.description,
    type: groupToCompletionType(slug.group),
    boost: groupToBoost(slug.group),
    apply: (view, _completion, _from, to) => {
      // Replace the entire trigger range with the canonical
      // ［＃<slug>］ form. The cursor lands after the closing ］.
      const insert = `［＃${slug.slug}］`;
      view.dispatch({
        changes: { from: ctx.from, to, insert },
        selection: { anchor: ctx.from + insert.length },
      });
    },
  };
}

function groupToCompletionType(group: AfmSlug["group"]): string {
  switch (group) {
    case "break":
      return "keyword";
    case "container":
      return "namespace";
    case "alignment":
      return "property";
    case "annotation":
      return "method";
    case "ruby":
      return "function";
  }
}

function groupToBoost(group: AfmSlug["group"]): number {
  // Common operations float to the top.
  switch (group) {
    case "break":
      return 50;
    case "container":
      return 30;
    case "annotation":
      return 20;
    default:
      return 0;
  }
}

/** Pure-function source so tests can drive it without a CM6 view. */
export const afmCompletionSource: CompletionSource = (cx) => {
  const annot = annotationContext(cx);
  if (annot === null) {
    if (!cx.explicit) {
      return null;
    }
    // Explicit invocation outside a trigger context: offer the full
    // catalogue at the cursor position. Apply will still produce a
    // ［＃…］ wrap.
    const here = { from: cx.pos };
    return {
      from: cx.pos,
      to: cx.pos,
      options: AFM_SLUGS.map((s) => slugToCompletion(s, here)),
      // `validFor` is a coarse "is this token still being edited" check.
      // We use a permissive pattern (any non-bracket / non-newline run)
      // because matching the full Japanese name set via Unicode property
      // escapes isn't portable across CM6 host regex flavours.
      validFor: /^[^[\]［］\n]*$/,
    };
  }
  const slugs = filterSlugs(annot.query);
  if (slugs.length === 0) {
    return null;
  }
  const result: CompletionResult = {
    from: annot.from,
    to: cx.pos,
    options: slugs.map((s) => slugToCompletion(s, { from: annot.from })),
    validFor: /^[［[][＃#][^］\]\n]*$/,
  };
  return result;
};

/** Returns a CM6 extension that wires the afm completion source. */
export function createAfmCompletion(): Extension {
  return autocompletion({ override: [afmCompletionSource] });
}
