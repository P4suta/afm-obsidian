# afm-obsidian

An [Obsidian](https://obsidian.md/) plugin that renders [Aozora Flavored
Markdown (afm)](https://github.com/P4suta/afm) — CommonMark + GFM +
Aozora Bunko typography (ruby, bouten, 縦中横, `［＃…］` annotations,
gaiji, accent decomposition) — inside the Obsidian preview pane and
live-preview editor.

## Status

Pre-alpha scaffolding. Plugin manifest, settings stub, and a placeholder
markdown post-processor only.

## What this gives you (target)

- A markdown post-processor registered with `registerMarkdownPostProcessor`
  that walks paragraphs containing afm sentinels (`｜…《…》`,
  `［＃…］`, `〔…〕`) and rewrites them into proper HTML at preview time.
- A live-preview decorator (CodeMirror 6 view plugin) for the
  edit pane.
- A settings tab for: writing mode (horizontal / vertical), bouten
  style preset, gaiji fallback policy.
- A bundled `afm.wasm` so that no external binary is needed (the plugin
  runs identically on macOS, Windows, Linux, iOS, and Android, where
  Obsidian Mobile cannot spawn subprocesses).

## Install

Until the plugin is listed in the Community Plugins registry, install
manually:

```sh
mkdir -p <vault>/.obsidian/plugins/afm-obsidian
cp main.js manifest.json styles.css <vault>/.obsidian/plugins/afm-obsidian/
```

Then enable it in **Settings → Community plugins → Installed plugins**.

## Build

```sh
npm install
npm run build       # bundles src/main.ts → main.js via esbuild
npm run dev         # rebuild on change
```

## Compatibility

- Obsidian ≥ 1.5.
- afm parser bundled as WASM (target: afm v0.2 onwards).

## Sibling projects

| Repo | Role |
|---|---|
| [`P4suta/aozora`](https://github.com/P4suta/aozora) | Aozora Bunko notation parser (Rust) |
| [`P4suta/afm`](https://github.com/P4suta/afm) | Aozora Flavored Markdown |
| [`P4suta/aozora-tools`](https://github.com/P4suta/aozora-tools) | Editor tooling |
| `P4suta/afm-hugo` | Hugo module |
| `P4suta/afm-zola` | Zola theme |
| **`P4suta/afm-obsidian`** (this repo) | **Obsidian plugin** |
| `P4suta/afm-logseq` | Logseq plugin |
| `P4suta/afm-pandoc` | Pandoc Lua filter |
| `P4suta/afm-typst` | Typst package |
| `P4suta/afm-epub` | EPUB3 generator |

## Licence

Dual-licensed under [Apache-2.0](./LICENSE-APACHE) OR [MIT](./LICENSE-MIT)
at the user's option. See [`NOTICE`](./NOTICE) for third-party material.
