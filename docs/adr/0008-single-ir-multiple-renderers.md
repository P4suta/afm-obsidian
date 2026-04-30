# 0008. Single IR, multiple renderers

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: architecture, IR

## Context

We have multiple output targets:

- **Reading-view HTML**: emitted by the inline post-processor, the
  ```afm code block adapter, and the document-mode adapter.
- **Live-preview decorations**: emitted by the CM6 ViewPlugin.
- **Semantic tokens**: a v0.1 stub for future host integrations
  (outline / breadcrumb panes, accessibility hints).

Each target needs its own concrete output (DocumentFragment, CM6
RangeSet, SemanticToken[]) but the *information content* is the
same: the structure of the parsed document.

## Decision

The IR (`src/ir/types.ts`) is the single contract. Renderers are
**pure functions** of `IRDocument → output`, with no shared state
and no method dispatch:

- `renderHtml(doc): DocumentFragment`
- `buildDecorationSet(candidates, state): DecorationSet`
- `renderSemanticTokens(doc): SemanticToken[]`

Tests pass IR fixtures directly, no parser involved. New renderers
(EPUB, Hugo shortcode, plain text) are implemented by adding one
new walker; existing code is untouched.

The IR shape is a **discriminated union** keyed on a string `kind`
literal. TypeScript's exhaustiveness check ensures every renderer
handles every IR variant — adding a new IR node forces a compile-
time fix-up across all renderers.

## Consequences

Easier:
- **Independent evolution**: renderers can be added without
  touching parsers; parsers can be optimised without touching
  renderers.
- **Test isolation**: snapshot tests live at the renderer level
  (small, deterministic IR fixtures) and at the parser level
  (source → IR snapshots). The IR contract is the firewall.
- **Differential rendering** (future): IR subtree hashes (Pillar 2)
  let renderers skip work for unchanged subtrees.

Harder:
- **Discipline**: renderers must NOT close over engine state. If a
  renderer needs configuration (writing mode, gaiji fallback), it
  takes it as an explicit argument. Side-effect-free walkers are
  the contract.
- **IR width**: every node carries `range?: SourceRange` and other
  optional fields, even when a renderer ignores them. The cost is
  a few words per node — negligible at our document sizes.

## References

- `src/ir/types.ts` — IR shape.
- `src/renderers/html.ts`, `decorations.ts`, `semantic.ts` — three
  renderers as concrete examples.
- `src/ir/from-wasm.ts`, `from-lezer.ts` — two parsers that produce
  the same IR.
