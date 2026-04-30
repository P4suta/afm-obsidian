# 0001. Bundle afm as WASM rather than spawning the CLI

- Status: accepted
- Date: 2026-04-28
- Deciders: @P4suta
- Tags: architecture, integration, mobile

## Context

afm — the Aozora Flavored Markdown reference parser — is implemented in
Rust and ships an `afm` CLI plus an `afm-wasm` crate (compiled to
`wasm32-unknown-unknown`).

Obsidian runs as an Electron app on desktop, but it also ships an
identical-feature mobile app on iOS and Android. Mobile platforms have
hard restrictions on subprocess spawning and dynamic code download.

Three integration shapes were considered:

1. **Spawn the `afm` binary** — rely on the user installing the `afm`
   CLI on their `$PATH`. Works on macOS / Linux / Windows desktop.
   Fails outright on iOS and Android, and is awkward to install on
   Windows for non-developers.
2. **HTTP backend** — call out to a hosted afm rendering service. Needs
   a server, breaks offline use (Obsidian's signature feature), and
   raises a privacy concern for vault contents.
3. **Bundled WASM** — compile `afm-parser` to `wasm32-unknown-unknown`,
   ship the `.wasm` artefact alongside the plugin's `main.js`, load it
   via `WebAssembly.instantiate` at plugin load.

## Decision

Adopt option 3: bundle afm as WASM. The plugin ships `main.js`,
`manifest.json`, `styles.css`, and `afm.wasm`. No external binary, no
network calls.

## Consequences

Easier:
- **Identical behaviour across platforms** — desktop, iOS, Android, and
  the Sync clients all run the same parser bytes.
- **Offline-first** — Obsidian's core promise stays intact.
- **No installation friction** — once the plugin is enabled, nothing
  else is needed.

Harder:
- **Bundle size** — afm's WASM bundle is expected at 1–2 MiB compressed
  (comparable to mermaid). We monitor this in CI; if it exceeds 5 MiB
  we revisit (lazy-load the parser the first time afm content is
  detected, etc.).
- **Synchronous loading** — `WebAssembly.instantiate` is async, so the
  post-processor must defer rendering until `await this.parser.ready`.
  Acceptable; matches Mermaid / KaTeX patterns in other plugins.
- **Upstream tracking** — we track afm's WASM crate via npm package
  release pinning; bumps need a manual rebuild.

## Alternatives considered

- **Spawn CLI** — rejected. Mobile parity is non-negotiable.
- **HTTP backend** — rejected. Breaks offline use and creates a
  privacy gradient inside vaults.

## References

- afm-wasm crate:
  <https://github.com/P4suta/aozora/tree/main/crates/aozora-wasm>
- Obsidian plugin API: <https://docs.obsidian.md/Plugins/Plugin>
- Obsidian mobile constraints:
  <https://docs.obsidian.md/Plugins/Getting+started/Mobile+development>
