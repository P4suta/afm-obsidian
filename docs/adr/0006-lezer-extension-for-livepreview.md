# 0006. Lezer extension for live-preview

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: editor, parsers, codemirror

## Context

Obsidian's editor is built on CodeMirror 6, which uses the Lezer
incremental parser. Markdown support comes from
`@codemirror/lang-markdown`, which exposes a `MarkdownConfig`
extension API: callers can add inline / block parsers, define new
node types, and tag highlight roles. GFM (strikethrough, tables,
task lists) is implemented this way.

We want to surface afm syntax (Ruby, Bouten, Gaiji, Annotation) in
the editor's syntax tree so:

- **Decoration ViewPlugin** can iterate `syntaxTree(state)` and
  build a `DecorationSet` in O(viewport).
- **Cursor-touch awareness** is correct: `selectionTouches(node)`
  uses real syntax-tree node ranges, not regex matches.
- **Other CM6 features** (folding, structural navigation,
  semantic-tokens consumers) get afm awareness for free.

## Decision

Implement an `MarkdownConfig` extension (`src/lezer/config.ts`)
with:

- `defineNodes` for every afm-specific node we want in the tree
  (Ruby, RubyBase, RubyReading, RubyMark, Bouten, BoutenBody,
  BoutenMark, Gaiji, GaijiPayload, GaijiMark, Annotation,
  AnnotationPayload, AnnotationMark).
- `parseInline` with one parser per construct
  (`src/lezer/inline.ts`). Each parser performs a bounded forward
  scan, builds an Element tree, and calls `cx.addElement`.

Node naming follows the Lezer convention: PascalCase, prefix
`Afm…`, mark suffixes for delimiters. Highlight tags are
conservative (`meta`, `annotation`, `processingInstruction`) — afm
syntax isn't code, so we don't try to repurpose the keyword/string
palette.

Wider markdown coverage (lists, tables, blockquotes, containers)
is intentionally NOT implemented in this extension. The Lezer side
is the *fast incremental projection*, not the canonical parser.
Block-level afm constructs go through afm-wasm (ADR-0002).

## Consequences

Easier:
- **CM6-canonical**: integrates with everything CM6 hosts already
  expect. Fold ranges, structural navigation, and future
  semantic-tokens layers all see afm nodes for free.
- **Incremental updates**: Lezer reuses subtrees on edits, so
  decoration rebuild is O(changed range), not O(document).

Harder:
- **Two parser implementations to keep in sync**: ADR-0002 covers
  this. The corpus test (`tests/dual-parser.test.ts`) is the gate.
- **Inline parser scan limits**: each parser caps its forward scan
  (64 chars for ruby, 256 for bouten / annotation) to avoid worst-
  case quadratic behaviour on malformed input. This is a soft
  upper bound; rare uses of unusually long ruby base strings won't
  match. Authors hit by this can use the ```afm fence path which
  goes through afm-wasm with no length cap.

## References

- `src/lezer/inline.ts`, `src/lezer/config.ts`, `src/lezer/index.ts`.
- `tests/dual-parser.test.ts` — cross-validation corpus.
- @lezer/markdown source: https://github.com/lezer-parser/markdown
