# afm-obsidian

An [Obsidian](https://obsidian.md/) plugin that brings [Aozora Flavored
Markdown (afm)](https://github.com/P4suta/afm) — CommonMark + GFM +
青空文庫記法 (ruby, bouten, 縦中横, `［＃…］` annotations, gaiji,
accent decomposition) — into the Obsidian preview pane and live-
preview editor.

## Status

**v0.1 in progress.** Inline post-processor, ```afm code-block
processor, frontmatter `afm: true` document mode, and CodeMirror 6
live-preview decorations are all wired. Canonical rendering uses a
Lezer-based fallback engine until the afm-wasm bundle is built;
that switch is one commit away once `crates/afm-wasm` is wasm-pack
built (see [docs/adr/0005](docs/adr/0005-worker-offload-with-cancellation.md)).

## What this gives you

- **Inline post-processor** that walks Obsidian's preview DOM and
  swaps out aozora-notation text nodes with proper HTML (`<ruby>`,
  bouten emphasis, gaiji wrappers, etc.). Backed by an Aho-Corasick
  matcher (see [docs/adr/0004](docs/adr/0004-aho-corasick-sentinel-matcher.md))
  and a content-addressed cache (Pillar 2) so re-renders are free.
- **```afm fenced code blocks** for full afm output (containers,
  page breaks, kaeriten — block-level constructs that Obsidian's
  CommonMark doesn't understand).
- **Frontmatter `afm: true` document mode** that renders an entire
  note through the afm pipeline ([ADR-0007](docs/adr/0007-source-line-indexed-document-mode.md)).
- **CodeMirror 6 live-preview** with cursor-aware decorations:
  ruby/bouten/gaiji annotations turn into widgets when the cursor
  is elsewhere, and revert to source as soon as you click in
  ([ADR-0006](docs/adr/0006-lezer-extension-for-livepreview.md)).
- **Linter integration** that surfaces afm parser diagnostics in
  the editor gutter (`@codemirror/lint`).
- **Settings** for writing mode, gaiji fallback, bouten style, and
  per-feature toggles. Changes apply live without a vault reload.

## Architecture

The plugin runs **two parsers** that share a typed IR contract:

- **afm-wasm** (Rust → WASM, in `../afm/crates/afm-wasm`) is the
  canonical batch parser, used by the inline post-processor, the
  ```afm adapter, the document-mode adapter, and the linter.
- **`@lezer/markdown` + afm extension** is the incremental parser
  that drives live-preview decorations and serves as a JS-only
  fallback when the WASM bundle isn't loaded.

Both produce the same `IRDocument` (see `src/ir/types.ts`).
Renderers (HTML / RangeSet / semantic tokens) are pure functions of
the IR, so adding a new output target is one walker.

The full architecture lives in [docs/adr/](docs/adr/):

- [0001](docs/adr/0001-bundle-afm-as-wasm.md) — bundle afm as WASM
- [0002](docs/adr/0002-dual-parser-with-ir-contract.md) — dual parser, IR contract
- [0003](docs/adr/0003-content-addressed-merkle-cache.md) — content-addressed Merkle cache
- [0004](docs/adr/0004-aho-corasick-sentinel-matcher.md) — Aho-Corasick sentinel matcher
- [0005](docs/adr/0005-worker-offload-with-cancellation.md) — Worker offload with cancellation
- [0006](docs/adr/0006-lezer-extension-for-livepreview.md) — Lezer extension for live-preview
- [0007](docs/adr/0007-source-line-indexed-document-mode.md) — source-line-indexed document mode
- [0008](docs/adr/0008-single-ir-multiple-renderers.md) — single IR, multiple renderers

## Development

Every operation runs inside Docker via `just`. Never invoke `bun`,
`vitest`, `wasm-pack`, or `cargo` on the host directly — the
toolchain (bun 1.2.23, Node 22, Rust 1.95, binaryen 129) is pinned
in the `Dockerfile`.

```sh
just install     # bun install (in dev container)
just check       # biome + tsc --noEmit
just test        # vitest with coverage gate
just bench       # vitest bench (writes bench/results/latest.json)
just bench-check # compare to bench/baselines/ (fails on >25% regression)
just dev         # esbuild watch
just build       # production bundle + check-wasm
just wasm        # rebuild afm.wasm from ../afm
just ci          # full pipeline (check + wasm + test + bench-check + build)
```

The first `just shell` command builds the dev image (~2 min cold,
seconds warm). Subsequent invocations reuse the named volumes
(`node-modules`, `bun-cache`, `cargo-registry`, `cargo-target`).

See [docs/BENCHMARKING.md](docs/BENCHMARKING.md) for the bench
discipline and [CONTRIBUTING.md](CONTRIBUTING.md) for the commit
hook setup.

## Install (manual, until listed)

Until the plugin lands in the Community Plugins registry:

```sh
mkdir -p <vault>/.obsidian/plugins/afm-obsidian
cp main.js manifest.json styles.css afm.wasm \
   <vault>/.obsidian/plugins/afm-obsidian/
```

Then enable it in **Settings → Community plugins → Installed plugins**.

## Compatibility

- Obsidian ≥ 1.5
- afm-markdown v0.2.6+
- Mobile (iOS / Android): same code path; WASM is loaded via
  `vault.adapter.readBinary` (no `fetch`, no subprocess).

## Sibling projects

| Repo | Role |
|---|---|
| [`P4suta/aozora`](https://github.com/P4suta/aozora) | Aozora Bunko notation parser (Rust) |
| [`P4suta/afm`](https://github.com/P4suta/afm) | Aozora Flavored Markdown |
| [`P4suta/aozora-tools`](https://github.com/P4suta/aozora-tools) | Editor tooling (VS Code, LSP, formatter) |
| `P4suta/aozora-obsidian` | Sibling plugin: pure aozora notation rendering |
| **`P4suta/afm-obsidian`** (this repo) | **Obsidian plugin for afm** |
| `P4suta/afm-hugo` | Hugo module |
| `P4suta/afm-zola` | Zola theme |
| `P4suta/afm-logseq` | Logseq plugin |
| `P4suta/afm-pandoc` | Pandoc Lua filter |
| `P4suta/afm-typst` | Typst package |
| `P4suta/afm-epub` | EPUB3 generator |

## Licence

Dual-licensed under [Apache-2.0](./LICENSE-APACHE) OR [MIT](./LICENSE-MIT)
at the user's option. See [`NOTICE`](./NOTICE) for third-party material.
