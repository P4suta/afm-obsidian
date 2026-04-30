// Lezer Tree → IR walker.
//
// Used by:
//   * the inline post-processor (so we have a JS-only path that
//     renders aozora notation without depending on the WASM bundle)
//   * the dual-parser cross-validation tests (Pillar 1) which
//     compare this projection against the WASM-produced IR for the
//     same source.
//
// Scope: this walker covers the afm-specific nodes that the Lezer
// extension defines (Ruby / Bouten / Gaiji / Annotation) plus a few
// markdown wrappers (Paragraph, ATXHeading) so that a complete IR
// document can be produced. Wider markdown coverage (lists, tables,
// blockquotes, etc.) is intentionally deferred — the canonical
// path for those is afm-wasm. This walker is the *fallback*.

import type { Tree, TreeCursor } from "@lezer/common";
import type {
  IRBlock,
  IRDocument,
  IRInline,
  IRInlineAnnotation,
  IRInlineBouten,
  IRInlineGaiji,
  IRInlineRuby,
} from "./types";
import { mkRange } from "./types";

/**
 * Transform a Lezer markdown parse Tree (configured with the afm
 * extension) into an `IRDocument`. The `source` argument is the
 * exact text that was parsed; we use it to slice node text content
 * (Lezer trees don't store text, only positions).
 */
export function fromLezer(tree: Tree, source: string): IRDocument {
  const blocks: IRBlock[] = [];
  const cursor = tree.cursor();
  if (cursor.firstChild()) {
    do {
      const block = takeBlock(cursor, source);
      if (block !== null) {
        blocks.push(block);
      }
    } while (cursor.nextSibling());
  }
  return { blocks, diagnostics: [] };
}

function takeBlock(cursor: TreeCursor, source: string): IRBlock | null {
  const name = cursor.name;
  const from = cursor.from;
  const to = cursor.to;
  const range = mkRange(from, to);
  switch (name) {
    case "Paragraph": {
      const children = collectInlineChildren(cursor, source);
      return { kind: "paragraph", children, range };
    }
    case "ATXHeading1":
    case "ATXHeading2":
    case "ATXHeading3":
    case "ATXHeading4":
    case "ATXHeading5":
    case "ATXHeading6": {
      const level = Number(name[name.length - 1]) as 1 | 2 | 3 | 4 | 5 | 6;
      const children = collectInlineChildren(cursor, source);
      return { kind: "heading", level, children, range };
    }
    default:
      return null; // unsupported blocks are skipped in this fallback walker
  }
}

function collectInlineChildren(blockCursor: TreeCursor, source: string): IRInline[] {
  // Capture the parent's full range *before* descending, so we can
  // reconstruct text segments that Lezer's markdown grammar represents
  // implicitly (i.e., the prose between named children, and the entire
  // body of a paragraph that has no inline syntax at all).
  const parentFrom = blockCursor.from;
  const parentTo = blockCursor.to;
  const out: IRInline[] = [];
  if (!blockCursor.firstChild()) {
    // No children — entire range is plain text.
    if (parentTo > parentFrom) {
      out.push({ kind: "text", value: source.slice(parentFrom, parentTo) });
    }
    return out;
  }
  let lastEnd = parentFrom;
  do {
    const name = blockCursor.name;
    if (name === "HeaderMark" || name.endsWith("Mark")) {
      lastEnd = blockCursor.to;
      continue;
    }
    if (blockCursor.from > lastEnd) {
      out.push({ kind: "text", value: source.slice(lastEnd, blockCursor.from) });
    }
    const node = takeInline(blockCursor, source);
    if (node !== null) {
      out.push(node);
    }
    lastEnd = blockCursor.to;
  } while (blockCursor.nextSibling());
  blockCursor.parent();
  if (lastEnd < parentTo) {
    out.push({ kind: "text", value: source.slice(lastEnd, parentTo) });
  }
  return out;
}

function takeInline(cursor: TreeCursor, source: string): IRInline | null {
  const range = mkRange(cursor.from, cursor.to);
  switch (cursor.name) {
    case "AfmRuby":
      return takeRuby(cursor, source, range);
    case "AfmBouten":
      return takeBouten(cursor, source, range);
    case "AfmGaiji":
      return takeGaiji(cursor, source, range);
    case "AfmAnnotation":
      return takeAnnotation(cursor, source, range);
    default: {
      // Fallback: render the verbatim source as text.
      const value = source.slice(cursor.from, cursor.to);
      return value.length === 0 ? null : { kind: "text", value };
    }
  }
}

function takeRuby(
  cursor: TreeCursor,
  source: string,
  range: ReturnType<typeof mkRange>,
): IRInlineRuby {
  const inner = readNamedChildren(cursor, source);
  const base = inner.AfmRubyBase ?? "";
  const reading = inner.AfmRubyReading ?? "";
  return {
    kind: "ruby",
    base: [{ kind: "text", value: base }],
    reading,
    explicit: true,
    range,
  };
}

function takeBouten(
  cursor: TreeCursor,
  source: string,
  range: ReturnType<typeof mkRange>,
): IRInlineBouten {
  const inner = readNamedChildren(cursor, source);
  const body = inner.AfmBoutenBody ?? "";
  return {
    kind: "bouten",
    children: [{ kind: "text", value: body }],
    style: "sesame",
    position: "right",
    range,
  };
}

function takeGaiji(
  cursor: TreeCursor,
  source: string,
  range: ReturnType<typeof mkRange>,
): IRInlineGaiji {
  const inner = readNamedChildren(cursor, source);
  const payload = inner.AfmGaijiPayload;
  return {
    kind: "gaiji",
    ...(payload !== undefined && { description: payload, fallbackText: payload }),
    range,
  };
}

function takeAnnotation(
  cursor: TreeCursor,
  source: string,
  range: ReturnType<typeof mkRange>,
): IRInlineAnnotation {
  const inner = readNamedChildren(cursor, source);
  const payload = inner.AfmAnnotationPayload ?? "";
  return { kind: "annotation", payload, range };
}

function readNamedChildren(cursor: TreeCursor, source: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cursor.firstChild()) {
    return out;
  }
  do {
    out[cursor.name] = source.slice(cursor.from, cursor.to);
  } while (cursor.nextSibling());
  cursor.parent();
  return out;
}
