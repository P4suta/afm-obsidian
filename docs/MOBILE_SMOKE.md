# Mobile smoke test plan

afm-obsidian is built to run identically across desktop, iOS, and
Android Obsidian. The plugin loader, the WASM bundle, the CodeMirror
6 live-preview, and the post-processor all share a single code path
— the WASM is loaded via `vault.adapter.readBinary()` (no `fetch`,
no subprocess) so the same `main.js` + `afm.wasm` artefacts work
on every platform.

This document is the manual smoke-test checklist that must pass
before tagging any release. Automated mobile testing is out of
scope for v0.1; the plan below is for a human tester running
through it on real hardware (or the iOS Simulator / Android
Emulator).

## Prerequisites

1. **A test vault** at `~/Documents/afm-smoke-vault` (desktop) or
   the platform equivalent. Populate it from
   `tests/fixtures/sandbox-vault/` (kept in repo, gitignored after
   first generation).
2. **Plugin artefacts** copied into
   `<vault>/.obsidian/plugins/afm-obsidian/`:
   - `main.js`
   - `manifest.json`
   - `styles.css`
   - `afm.wasm`
3. Plugin enabled via **Settings → Community plugins → Installed
   plugins → afm-obsidian**.
4. iCloud / Obsidian Sync or manual file transfer to get the vault
   onto the test device.

## Platforms covered

| Platform | Required hardware / software |
|---|---|
| iOS | iPhone with iOS ≥ 17.0 + Obsidian ≥ 1.5 |
| iPadOS | iPad with iPadOS ≥ 17.0 + Obsidian ≥ 1.5 |
| Android | Phone with Android ≥ 12 + Obsidian ≥ 1.5 |
| Desktop sanity | macOS / Windows / Linux with Obsidian ≥ 1.5 |

## Test cases

Each case has a **Setup** (vault state to prepare), an **Action**
(what the tester does), and an **Expected** (the observable
result). Mark each Pass / Fail in the release checklist (see end).

### 1. Plugin load

- **Setup**: Plugin is installed but disabled.
- **Action**: Enable it via the Settings panel.
- **Expected**: No console errors. The Settings panel grows a new
  **Aozora Flavored Markdown** section with all toggles populated
  at default values.
- **Mobile-specific check**: WASM is loaded via
  `vault.adapter.readBinary` — confirm via `console.info` log on
  desktop (mobile has no console access; trust desktop +
  cross-check the artefact manifest).

### 2. Inline ruby in a regular note

- **Setup**: Create note `inline.md` containing:
  ```markdown
  これは｜漢字《かんじ》です。
  ```
- **Action**: Open in reading-view (`Cmd-Click` / tap title).
- **Expected**: The text renders as `これは漢字(かんじ)です。`
  with `かんじ` displayed above `漢字` as ruby.
- **Mobile-specific check**: ruby renders at a sensible size on a
  small screen (no overflow, no clipping).

### 3. Live-preview decoration with cursor-touch fallback

- **Setup**: Same note as above, switch to **Live Preview**.
- **Action 1**: Place the cursor outside the ruby span.
- **Expected 1**: Ruby is rendered as a widget (looks like reading
  view).
- **Action 2**: Place the cursor *inside* `漢字`.
- **Expected 2**: The widget reverts to source: `｜漢字《かんじ》`.
- **Mobile-specific check**: Tap-to-position the cursor inside the
  ruby on iOS / Android works as expected.

### 4. ```afm fenced code block

- **Setup**: Create note `block.md` with:

  ````markdown
  ```afm
  ［＃ここから２字下げ］
  ｜漢字《かんじ》です。
  ［＃ここで字下げ終わり］
  ```
  ````

- **Action**: Open in reading view.
- **Expected**: A bordered container with 2-em indent containing
  the ruby. Hover (or long-press on mobile) on the gaiji box shows
  the indent annotation.

### 5. Frontmatter `afm: true` mode

- **Setup**: Create note `doc.md` with:
  ```markdown
  ---
  afm: true
  ---
  # Title｜title《Daimei》
  これは段落｜文《ぶん》です。
  ［＃ここから２字下げ］
  字下げされた段落｜文《ぶん》。
  ［＃ここで字下げ終わり］
  ```
- **Action**: Open in reading view.
- **Expected**: The whole document renders through the afm
  pipeline. Container constructs work across blocks (the
  `［＃ここから２字下げ］` and `［＃ここで字下げ終わり］` pair
  produce a single 2-em-indented region).

### 6. Settings live-reload

- **Setup**: Open `inline.md` in reading view.
- **Action**: Change the **Writing mode** setting to **Vertical**.
- **Expected**: The reading view re-renders with vertical writing.
  No restart needed.
- **Mobile-specific check**: Vertical writing renders correctly
  inside the Obsidian mobile preview pane (no horizontal-scroll
  overflow).

### 7. Gaiji fallback modes

- **Setup**: Create note `gaiji.md` with:
  ```markdown
  ※［＃魚＋花、第3水準1-94-32］
  ```
- **Action**: Cycle the **Gaiji fallback** setting through
  `description` → `image` → `codepoint`.
- **Expected**: The displayed glyph form follows the setting:
  - `description`: italic `〔魚＋花〕`
  - `codepoint`: monospace codepoint string
  - `image`: same as description (image mode is wired but no
    asset pipeline ships in v0.1).

### 8. Linter diagnostics

- **Setup**: Create note `lint.md` with malformed afm:
  ```markdown
  ｜base《unclosed
  ```
- **Action**: Open in source mode.
- **Expected**: A gutter marker (warning or error icon) shows on
  the affected line. Hover / long-press shows the diagnostic
  message.

### 9. Performance — typing burst

- **Setup**: A note ~100 KB with mixed content (use
  `tests/fixtures/sandbox-vault/large.md`).
- **Action**: Open in Live Preview, scroll to the middle, type
  rapidly (a paragraph) and observe.
- **Expected**: No visible jank. Frame rate stays at 60 fps (use
  Safari Web Inspector on iOS to confirm).
- **Soft target**: 100 burst keystrokes complete in under 2 s on
  an iPhone 12 / Pixel 6.

### 10. Mobile-specific: vault on iCloud / Obsidian Sync

- **Setup**: Vault synced via Obsidian Sync. Edit a note on
  desktop and observe the change reach the iPhone (or vice-versa).
- **Action**: Edit the synced note while it's open on both ends.
- **Expected**: No corruption, no missing renders, no permanent
  layout shift on the mobile side.

## Checklist (paste into release issue)

```
- [ ] 1.  Plugin load                            (iOS / iPadOS / Android / Desktop)
- [ ] 2.  Inline ruby in a regular note          (iOS / iPadOS / Android / Desktop)
- [ ] 3.  Live-preview cursor-touch fallback     (iOS / iPadOS / Android / Desktop)
- [ ] 4.  ```afm fenced code block               (iOS / iPadOS / Android / Desktop)
- [ ] 5.  Frontmatter afm: true mode             (iOS / iPadOS / Android / Desktop)
- [ ] 6.  Settings live-reload                   (iOS / iPadOS / Android / Desktop)
- [ ] 7.  Gaiji fallback modes                   (iOS / iPadOS / Android / Desktop)
- [ ] 8.  Linter diagnostics                     (Desktop only — gutter on mobile is hidden)
- [ ] 9.  Performance — typing burst             (iOS / Android)
- [ ] 10. Sync round-trip                        (iOS / Android)
```

## Known limitations on mobile

These are documented expected gaps; they should NOT cause a smoke
fail.

- **No file dialog for image-mode gaiji**: image fallback ships
  text in v0.1; the asset pipeline is a v0.2 feature.
- **Performance on first render of `frontmatter: afm`**: the
  per-file pre-render parses the entire document on the first
  block call. Documents over ~500 KB may show a brief delay
  (≤200 ms) on the first paint.
- **No console**: console errors only surface on desktop.

## After-test

- File any failures as GitHub Issues, tagged `mobile`.
- If smoke passes, paste the completed checklist into the
  release-cut issue and proceed to `git tag v0.1.x`.
