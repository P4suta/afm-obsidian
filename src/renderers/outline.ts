// Outline projection: IR → navigable hierarchy.
//
// The outline pane is one of three IR consumers (alongside the
// HTML and decoration renderers, see ADR-0008). It produces a tree
// of headings (and, optionally, top-level container blocks) so the
// host view can render a clickable jump-list.
//
// Algorithm: walk the IR's top-level blocks, accumulate headings
// with their levels, and use a level-aware stack to nest them. A
// level-3 heading appearing under a level-1 becomes a grandchild
// rather than a sibling. Top-level afm `container` blocks (indent
// regions, keigakomi, etc.) are also surfaced — they're often
// load-bearing structural markers in 青空文庫 corpus.

import type { IRBlock, IRDocument, IRInline } from "../ir/types";

export interface OutlineNode {
  /** Display label — concatenation of inline text content. */
  readonly label: string;
  /** Source line (1-based) the host can use to jump to. */
  readonly line: number;
  /** 1..6 for headings, 0 for synthetic / container roots. */
  readonly level: number;
  /** Coarse classification for icon hints. */
  readonly kind: "heading" | "container" | "sectionBreak";
  readonly children: OutlineNode[];
}

/**
 * Walk `doc.blocks` and produce a forest of outline nodes.
 *
 * The forest order mirrors source order; nesting is computed from
 * heading levels (h1 → h2 → h3, …). A heading at the same or
 * shallower level closes the current chain back to its level.
 */
export function extractOutline(doc: IRDocument): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const block of doc.blocks) {
    const node = blockToOutlineNode(block);
    if (node === null) {
      continue;
    }
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (top !== undefined && top.level < node.level) {
        break;
      }
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[stack.length - 1];
      if (parent !== undefined) {
        parent.children.push(node);
      }
    }
    stack.push(node);
  }
  return roots;
}

function blockToOutlineNode(block: IRBlock): OutlineNode | null {
  switch (block.kind) {
    case "heading":
      return {
        label: textContent(block.children),
        line: block.sourceLine ?? 0,
        level: block.level,
        kind: "heading",
        children: [],
      };
    case "container":
      // Containers don't carry a heading text directly; surface the
      // first paragraph's inline content (or the subtype) as the label.
      return {
        label: containerLabel(block),
        line: block.sourceLine ?? 0,
        level: 7, // deeper than any heading so they nest under the nearest heading
        kind: "container",
        children: [],
      };
    case "sectionBreak":
      return {
        label: `[${block.subtype}]`,
        line: block.sourceLine ?? 0,
        level: 7,
        kind: "sectionBreak",
        children: [],
      };
    default:
      return null;
  }
}

function containerLabel(block: Extract<IRBlock, { kind: "container" }>): string {
  const subtype = block.subtype;
  // Pick the first paragraph's text as a hint, falling back to the
  // subtype name if no paragraphs are present.
  for (const child of block.children) {
    if (child.kind === "paragraph") {
      const text = textContent(child.children).trim();
      if (text.length > 0) {
        return `${subtype}: ${truncate(text, 40)}`;
      }
    }
  }
  if (block.indentLevel !== undefined) {
    return `${subtype} (${block.indentLevel})`;
  }
  return subtype;
}

function textContent(inlines: ReadonlyArray<IRInline>): string {
  let out = "";
  for (const node of inlines) {
    out += inlineText(node);
  }
  return out;
}

function inlineText(node: IRInline): string {
  switch (node.kind) {
    case "text":
    case "code":
      return node.value;
    case "tcy":
      return node.text;
    case "annotation":
      return node.resolved ?? `[${node.payload}]`;
    case "gaiji":
      return node.fallbackText ?? node.description ?? "";
    case "lineBreak":
      return " ";
    case "strong":
    case "emphasis":
      return textContent(node.children);
    case "link":
      return textContent(node.children);
    case "ruby":
    case "doubleRuby":
      return textContent(node.base);
    case "bouten":
      return textContent(node.children);
  }
}

function truncate(s: string, max: number): string {
  if (s.length <= max) {
    return s;
  }
  return `${s.slice(0, max - 1)}…`;
}
