# Contributing to afm-obsidian

Thank you for considering a contribution. This document covers the local
flow, the licence agreement, and the conventions the repo enforces.

## Licence agreement

By submitting a contribution to this repository you agree that your
contribution is offered under the project's dual licence — Apache-2.0 OR
MIT, at the user's option. There is no separate CLA; the act of opening
a pull request constitutes acceptance.

## Issues vs discussions

- Use **Issues** for confirmed bugs, regressions, or concrete feature
  proposals.
- Use **Discussions** for open-ended questions and design ideas.

Security issues do not go in either — see [`SECURITY.md`](./SECURITY.md).

## Local development

The plugin builds with esbuild against the `obsidian` API package.

Prerequisites:
- **Node.js** ≥ 22 (LTS).
- An Obsidian installation with Developer mode enabled.

```sh
npm install
npm run dev          # esbuild watch mode → main.js
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
```

To test inside Obsidian, symlink the plugin folder into your vault:

```sh
ln -s "$PWD" "$OBSIDIAN_VAULT/.obsidian/plugins/afm-obsidian"
```

Then **Settings → Community plugins** → enable. Reload after each rebuild
with **Ctrl/Cmd-R** in the Developer Tools window.

## Coding conventions

- **TypeScript strict mode.** No `any` outside vendor declaration files.
- **No fetch / spawn at runtime.** Mobile compatibility means no
  subprocesses. The afm parser ships as bundled WASM; everything stays
  in-process. (See ADR-0001.)
- **CSS** uses the same token catalogue as `afm/crates/afm-book/theme/`
  to keep visual parity with Hugo / Zola previews.

## Conventional Commits

Allowed scopes: `processor`, `livepreview`, `settings`, `wasm`,
`styles`, `manifest`, `docs`, `ci`.

## Pull request gates

- `npm run typecheck && npm run lint && npm test` all green.
- Plugin loads inside Obsidian without console errors on the example
  vault under `tests/fixtures/`.
- README and any touched ADR updated in the same PR.
