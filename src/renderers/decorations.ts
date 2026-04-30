// Lezer-tree-driven decoration renderer for the live-preview editor.
//
// We walk `syntaxTree(state)` over the visible viewport and emit a
// `DecorationSet` that replaces each afm syntax node with either a
// pretty widget (when the cursor is NOT touching the range) or a
// `Decoration.mark` (when it is — Obsidian's own italic / bold
// behaviour, mirrored). Cursor-touch awareness preserves direct
// editing: as soon as the user clicks into a ruby, it reverts to
// raw source so they can edit the reading.
//
// Why a Lezer tree and not regex
// ------------------------------
// The tree updates incrementally as the user edits (see Pillar 5);
// the alternative — running regex matchers on every keystroke —
// burns CPU on viewports with thousands of lines. The decoration
// build is also O(viewport) thanks to `iterate({from, to})`.

import { syntaxTree } from "@codemirror/language";
import { type EditorState, RangeSetBuilder } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView, WidgetType } from "@codemirror/view";
import { AFM_CLASSES } from "../foundations/classes";

// ---------------------------------------------------------------------------
// Widgets — replace ranges with pretty DOM (when cursor is not touching).
// ---------------------------------------------------------------------------

class RubyWidget extends WidgetType {
  constructor(
    readonly base: string,
    readonly reading: string,
  ) {
    super();
  }
  override eq(other: WidgetType): boolean {
    return (
      other instanceof RubyWidget && other.base === this.base && other.reading === this.reading
    );
  }
  toDOM(): HTMLElement {
    const ruby = document.createElement("ruby");
    ruby.appendChild(document.createTextNode(this.base));
    const rt = document.createElement("rt");
    rt.appendChild(document.createTextNode(this.reading));
    ruby.appendChild(rt);
    return ruby;
  }
}

class BoutenWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  override eq(other: WidgetType): boolean {
    return other instanceof BoutenWidget && other.text === this.text;
  }
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = `${AFM_CLASSES.bouten} ${AFM_CLASSES.boutenGoma} ${AFM_CLASSES.boutenRight}`;
    span.appendChild(document.createTextNode(this.text));
    return span;
  }
}

class GaijiWidget extends WidgetType {
  constructor(readonly payload: string) {
    super();
  }
  override eq(other: WidgetType): boolean {
    return other instanceof GaijiWidget && other.payload === this.payload;
  }
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = AFM_CLASSES.gaiji;
    span.appendChild(document.createTextNode(`〔${this.payload}〕`));
    return span;
  }
}

class AnnotationWidget extends WidgetType {
  constructor(readonly payload: string) {
    super();
  }
  override eq(other: WidgetType): boolean {
    return other instanceof AnnotationWidget && other.payload === this.payload;
  }
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = AFM_CLASSES.annotation;
    span.title = this.payload;
    span.appendChild(document.createTextNode("◇"));
    return span;
  }
}

// Cached `Decoration.mark` instances — RangeSet diff efficiency
// requires equal markers to compare equal by reference.
const RUBY_MARK = Decoration.mark({ class: `${AFM_CLASSES.annotation} afm-mark-ruby` });
const BOUTEN_MARK = Decoration.mark({ class: AFM_CLASSES.bouten });
const GAIJI_MARK = Decoration.mark({ class: AFM_CLASSES.gaiji });
const ANNOTATION_MARK = Decoration.mark({ class: AFM_CLASSES.annotation });

// ---------------------------------------------------------------------------
// Tree walker (testable in isolation)
// ---------------------------------------------------------------------------

export interface DecorationCandidate {
  readonly from: number;
  readonly to: number;
  readonly kind: "ruby" | "bouten" | "gaiji" | "annotation";
  readonly base?: string;
  readonly reading?: string;
  readonly payload?: string;
}

/**
 * Walk `syntaxTree(state)` over a viewport and produce a list of
 * decoration candidates. Pure-ish (only reads `state`), trivially
 * testable. The actual Decoration construction happens in
 * `buildDecorations` below.
 */
export function collectAfmDecorations(
  state: EditorState,
  viewport: { from: number; to: number },
): DecorationCandidate[] {
  const out: DecorationCandidate[] = [];
  const tree = syntaxTree(state);
  tree.iterate({
    from: viewport.from,
    to: viewport.to,
    enter(node) {
      switch (node.name) {
        case "AfmRuby": {
          // Find AfmRubyBase / AfmRubyReading children to extract text.
          let base = "";
          let reading = "";
          const child = node.node.firstChild;
          for (let c = child; c !== null; c = c.nextSibling) {
            if (c.name === "AfmRubyBase") {
              base = state.doc.sliceString(c.from, c.to);
            } else if (c.name === "AfmRubyReading") {
              reading = state.doc.sliceString(c.from, c.to);
            }
          }
          out.push({ from: node.from, to: node.to, kind: "ruby", base, reading });
          return false; // do not descend
        }
        case "AfmBouten": {
          const body = node.node.getChild("AfmBoutenBody");
          const text = body !== null ? state.doc.sliceString(body.from, body.to) : "";
          out.push({ from: node.from, to: node.to, kind: "bouten", payload: text });
          return false;
        }
        case "AfmGaiji": {
          const payloadNode = node.node.getChild("AfmGaijiPayload");
          const payload =
            payloadNode !== null ? state.doc.sliceString(payloadNode.from, payloadNode.to) : "";
          out.push({ from: node.from, to: node.to, kind: "gaiji", payload });
          return false;
        }
        case "AfmAnnotation": {
          const payloadNode = node.node.getChild("AfmAnnotationPayload");
          const payload =
            payloadNode !== null ? state.doc.sliceString(payloadNode.from, payloadNode.to) : "";
          out.push({ from: node.from, to: node.to, kind: "annotation", payload });
          return false;
        }
        default:
          return undefined;
      }
    },
  });
  return out;
}

/** Returns true if any selection range overlaps `[from, to]`. */
export function selectionTouches(state: EditorState, from: number, to: number): boolean {
  for (const range of state.selection.ranges) {
    if (range.from <= to && range.to >= from) {
      return true;
    }
  }
  return false;
}

/** Build a `DecorationSet` from `candidates`, honouring cursor-touch fallback. */
export function buildDecorationSet(
  candidates: readonly DecorationCandidate[],
  state: EditorState,
): DecorationSet {
  // Pre-sort: replace decorations need from-position order. iterate already
  // returns them in source order, so candidates is already sorted.
  const builder = new RangeSetBuilder<Decoration>();
  for (const c of candidates) {
    if (selectionTouches(state, c.from, c.to)) {
      builder.add(c.from, c.to, markFor(c.kind));
    } else {
      builder.add(c.from, c.to, replaceFor(c));
    }
  }
  return builder.finish();
}

function markFor(kind: DecorationCandidate["kind"]): Decoration {
  switch (kind) {
    case "ruby":
      return RUBY_MARK;
    case "bouten":
      return BOUTEN_MARK;
    case "gaiji":
      return GAIJI_MARK;
    case "annotation":
      return ANNOTATION_MARK;
  }
}

function replaceFor(c: DecorationCandidate): Decoration {
  switch (c.kind) {
    case "ruby":
      return Decoration.replace({ widget: new RubyWidget(c.base ?? "", c.reading ?? "") });
    case "bouten":
      return Decoration.replace({ widget: new BoutenWidget(c.payload ?? "") });
    case "gaiji":
      return Decoration.replace({ widget: new GaijiWidget(c.payload ?? "") });
    case "annotation":
      return Decoration.replace({ widget: new AnnotationWidget(c.payload ?? "") });
  }
}

// ---------------------------------------------------------------------------
// CM6 ViewPlugin — builds DecorationSet on every view update.
// ---------------------------------------------------------------------------

import { type PluginValue, ViewPlugin, type ViewUpdate } from "@codemirror/view";

class AfmDecorationView implements PluginValue {
  decorations: DecorationSet;
  constructor(view: EditorView) {
    this.decorations = this.#build(view);
  }
  update(u: ViewUpdate): void {
    if (u.docChanged || u.viewportChanged || u.selectionSet) {
      this.decorations = this.#build(u.view);
    }
  }
  #build(view: EditorView): DecorationSet {
    const candidates = collectAfmDecorations(view.state, view.viewport);
    return buildDecorationSet(candidates, view.state);
  }
}

/**
 * Returns a CM6 extension that, on every view update (doc / viewport
 * / selection change), recomputes afm decorations. Wire this into
 * the editor in `src/adapters/livepreview-extension.ts`.
 */
export const afmDecorationsExtension = ViewPlugin.fromClass(AfmDecorationView, {
  decorations: (v) => v.decorations,
});
