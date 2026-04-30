# 0002. Dual parser with IR as the contract

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: architecture, parsers, IR

## Context

The plugin needs to parse afm content twice:

1. **Canonical**: full afm pipeline (CommonMark + GFM + aozora) for
   reading-view rendering, ```afm code blocks, and frontmatter
   `afm: true` whole-document mode. Correctness is non-negotiable.
2. **Incremental**: a fast, edit-time-friendly parse for the live-
   preview decoration plugin. Must update at 60 fps under burst
   typing on documents up to several thousand blocks.

afm-markdown (Rust, compiled to WASM) is the reference implementation
and the authoritative parser. It is, however, designed for one-shot
batch rendering — its parse is O(document) on every change. Wrapping
it in incremental machinery would mean re-implementing comrak's
block parser as an incremental engine, which is a year of work.

## Decision

Run **two parsers in parallel**, sharing a common IR contract:

- **afm-wasm** (Rust → WASM) is the canonical batch parser. Used in
  the inline post-processor, the ```afm code-block adapter, the
  document-mode adapter, and the linter.
- **`@lezer/markdown` + afm extension** is the incremental parser.
  Used by the CodeMirror 6 ViewPlugin to drive cursor-aware
  decorations, and as a JS-only fallback when WASM isn't bundled
  (during development, on hosts that fail Worker spawn, etc.).

Both produce the same `IRDocument` shape (see
`src/ir/types.ts`). Renderers (HTML / RangeSet decorations /
semantic tokens) are written against the IR, not against either
parser, so the choice of parser stays internal to the engine bridge.

The duplication is intentional. Property-based testing on a corpus
verifies that both parsers project the same source to structurally-
equal IR (`tests/dual-parser.test.ts`).

## Consequences

Easier:
- **Live-preview is fast**: O(viewport) re-render instead of
  O(document) re-parse on every keystroke.
- **Renderers are decoupled**: adding a new output target (outline
  pane, semantic tokens, EPUB export) means writing one IR walker.
- **Fallback path**: when afm-wasm isn't available we still have a
  working subset (inline aozora rendering) via the Lezer side.

Harder:
- **Two parsers to keep in sync**: the dual-parser test is the
  contract; if it diverges, one side has a bug.
- **Lezer extension scope**: we deliberately implement only inline
  aozora syntax in the Lezer extension (Ruby, Bouten, Annotation,
  Gaiji). Block-level afm (containers, page breaks) is handled
  exclusively by afm-wasm. The dual-parser test asserts agreement
  on the inline subset, not on block structure.

## Alternatives considered

- **Single parser (afm-wasm only)** — rejected. Live-preview
  responsiveness would suffer for large documents; full re-parse
  cost is dominated by comrak's block scanner.
- **Single parser (Lezer only)** — rejected. We'd be re-implementing
  the entire afm grammar in TS, with no canonical reference to
  validate against.
- **Tree-sitter aozora (from aozora-tools)** — rejected for v0.1.
  Building a CM6 ↔ tree-sitter adapter is custom work; Lezer plugs
  into `@codemirror/lang-markdown` natively.

## References

- `src/ir/types.ts` — discriminated-union IR shape.
- `src/lezer/inline.ts` — afm Lezer parsers.
- `src/worker/main-thread-bridge.ts` — engine selection.
- `tests/dual-parser.test.ts` — corpus cross-validation.
