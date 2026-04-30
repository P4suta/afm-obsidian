# 0007. Source-line-indexed full-document mode

- Status: accepted
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: architecture, frontmatter

## Context

The frontmatter `afm: true` mode makes a whole note render through
the full afm pipeline (markdown + GFM + aozora) instead of through
Obsidian's CommonMark. The challenge: Obsidian's post-processor
runs **per-block**, but afm has constructs that span blocks
(`［＃ここから２字下げ］...［＃ここで字下げ終わり］` containers, page-
break / section-break sequences). Rendering each block in isolation
breaks these.

## Decision

Per-file pre-render with a source-line → element index:

1. On the first post-processor call for a file F, read the full
   source via `app.vault.cachedRead(F)`.
2. Run `engine.renderAfm(source)` once. The afm-wasm renderer
   stamps every top-level block with `data-afm-source-line="N"`
   (Pillar 6's upstream change).
3. Cache the rendered fragment plus the line→element index keyed
   on `hash64(source)`.
4. For each block-level post-processor call, look up the source
   line via `ctx.getSectionInfo(el).lineStart`, slice the
   corresponding elements out of the cached fragment, and replace
   the post-processor's `el` children.

Cache invalidation is content-hash-based: a new `hash64(source)`
on the next `cachedRead` invalidates the entry automatically.

## Consequences

Easier:
- **Block-spanning constructs work**: containers, page breaks, and
  any other afm structure that's wider than one Obsidian block
  render correctly because the entire document was parsed in one
  go.
- **Single WASM call per file**: 1000 post-processor calls share
  one parse, paid once.

Harder:
- **Memory**: rendered fragments stay in the cache for the LRU
  window (32 files by default). At ~100 KiB per file fragment,
  worst-case ~3 MiB. Acceptable.
- **First call latency**: the very first block of a freshly-opened
  afm file pays the full document parse. Mitigation: pre-warm via
  `app.workspace.on("file-open", …)` is a v0.2 concern.

## Alternatives considered

- **Block-by-block isolated rendering**: rejected (breaks block-
  spanning containers).
- **Replace Obsidian's markdown renderer**: not a public API.
  Obsidian doesn't expose a hook to swap the markdown parser; the
  post-processor pattern is the documented integration point.

## References

- `src/adapters/document-processor.ts` — implementation.
- `src/foundations/classes.ts::AFM_DATA_ATTRS.sourceLine` — the
  attribute name.
- afm Stage 0 plan (`crates/afm-wasm`) — emits the
  `data-afm-source-line` attribute.
