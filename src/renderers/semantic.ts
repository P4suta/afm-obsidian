// IR → SemanticTokens projection (v0.1: scaffolded, full mapping in v0.2).
//
// Semantic tokens are an editor-side concept (LSP-style) that lets
// host editors decorate syntax with richer information than a plain
// CSS class can carry. Obsidian's CodeMirror 6 host doesn't currently
// expose a generic semantic-tokens layer, but the abstraction is
// useful as the contract for:
//
//   * future outline / breadcrumb panes
//   * host integrations (Logseq, Hugo, Zola previews) that DO consume
//     semantic tokens
//   * accessibility (screen-reader hints for ruby readings, bouten
//     emphasis, gaiji descriptions)
//
// The renderer is a pure function `IRDocument → SemanticToken[]`
// over the same IR contract (Pillar 7). It walks every block and
// inline node and emits tokens for the afm-specific kinds.

import type { IRBlock, IRDocument, IRInline, SourceRange } from "../ir/types";

export type SemanticTokenKind =
  | "ruby"
  | "rubyBase"
  | "rubyReading"
  | "bouten"
  | "gaiji"
  | "annotation"
  | "tcy"
  | "container"
  | "pageBreak"
  | "sectionBreak";

export interface SemanticToken {
  readonly kind: SemanticTokenKind;
  readonly range: SourceRange;
  /** Free-form metadata; consumers pick what they understand. */
  readonly meta?: Readonly<Record<string, string | number | boolean>>;
}

/** Walk an IR document and emit semantic tokens for every afm-aware node. */
export function renderSemanticTokens(doc: IRDocument): SemanticToken[] {
  const out: SemanticToken[] = [];
  for (const block of doc.blocks) {
    walkBlock(block, out);
  }
  return out;
}

function walkBlock(block: IRBlock, out: SemanticToken[]): void {
  switch (block.kind) {
    case "paragraph":
    case "heading":
      for (const inline of block.children) {
        walkInline(inline, out);
      }
      break;
    case "blockquote":
      for (const child of block.children) {
        walkBlock(child, out);
      }
      break;
    case "list":
      for (const item of block.items) {
        for (const child of item.children) {
          walkBlock(child, out);
        }
      }
      break;
    case "codeBlock":
    case "thematicBreak":
      break;
    case "table":
      for (const cell of block.header.cells) {
        for (const inline of cell) {
          walkInline(inline, out);
        }
      }
      for (const row of block.rows) {
        for (const cell of row.cells) {
          for (const inline of cell) {
            walkInline(inline, out);
          }
        }
      }
      break;
    case "container":
      if (block.range !== undefined) {
        out.push({
          kind: "container",
          range: block.range,
          meta: {
            subtype: block.subtype,
            ...(block.indentLevel !== undefined && { indentLevel: block.indentLevel }),
          },
        });
      }
      for (const child of block.children) {
        walkBlock(child, out);
      }
      break;
    case "pageBreak":
      if (block.range !== undefined) {
        out.push({ kind: "pageBreak", range: block.range });
      }
      break;
    case "sectionBreak":
      if (block.range !== undefined) {
        out.push({ kind: "sectionBreak", range: block.range, meta: { subtype: block.subtype } });
      }
      break;
  }
}

function walkInline(node: IRInline, out: SemanticToken[]): void {
  switch (node.kind) {
    case "text":
    case "code":
    case "lineBreak":
      return;
    case "strong":
    case "emphasis":
    case "link":
      for (const child of node.children) {
        walkInline(child, out);
      }
      return;
    case "ruby":
    case "doubleRuby":
      if (node.range !== undefined) {
        out.push({
          kind: "ruby",
          range: node.range,
          meta:
            node.kind === "ruby"
              ? { reading: node.reading }
              : { outer: node.outer, inner: node.inner },
        });
      }
      for (const child of node.base) {
        walkInline(child, out);
      }
      return;
    case "bouten":
      if (node.range !== undefined) {
        out.push({
          kind: "bouten",
          range: node.range,
          meta: { style: node.style, position: node.position },
        });
      }
      for (const child of node.children) {
        walkInline(child, out);
      }
      return;
    case "gaiji":
      if (node.range !== undefined) {
        const meta: Record<string, string> = {};
        if (node.codepoint !== undefined) {
          meta.codepoint = node.codepoint;
        }
        if (node.description !== undefined) {
          meta.description = node.description;
        }
        out.push({ kind: "gaiji", range: node.range, meta });
      }
      return;
    case "tcy":
      if (node.range !== undefined) {
        out.push({ kind: "tcy", range: node.range, meta: { text: node.text } });
      }
      return;
    case "annotation":
      if (node.range !== undefined) {
        out.push({
          kind: "annotation",
          range: node.range,
          meta: {
            payload: node.payload,
            ...(node.resolved !== undefined && { resolved: node.resolved }),
          },
        });
      }
      return;
  }
}
