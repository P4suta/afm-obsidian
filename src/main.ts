// Plugin entry point. Wires the engine, the four content-processor
// adapters, the live-preview extension, and the linter into the
// Obsidian Plugin lifecycle.
//
// Settings changes flow through `saveSettings()` → `applySettings()`
// which:
//   * re-issues a transaction to reconfigure the live-preview compartment,
//   * triggers a preview rerender so the post-processor settings (writing
//     mode, gaiji fallback) take effect immediately.

import { type MarkdownView, Plugin, type WorkspaceLeaf } from "obsidian";
import { createCodeBlockProcessor } from "./adapters/codeblock-processor";
import { createAfmCompletion } from "./adapters/completion-extension";
import { createDocumentProcessor } from "./adapters/document-processor";
import { createInlinePostprocessor } from "./adapters/inline-postprocessor";
import { createAfmLinter } from "./adapters/lint-extension";
import { AfmLivePreview, afmExtension } from "./adapters/livepreview-extension";
import { AFM_OUTLINE_VIEW_TYPE, AfmOutlineView } from "./adapters/outline-view";
import { type AfmSettings, AfmSettingTab, DEFAULT_SETTINGS } from "./settings";
import { type AfmEngine, createAfmEngine } from "./worker/main-thread-bridge";

export default class AfmPlugin extends Plugin {
  settings!: AfmSettings;
  #engine!: AfmEngine;
  #livePreview = new AfmLivePreview();

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.#engine = createAfmEngine();
    this.addSettingTab(new AfmSettingTab(this.app, this));

    // capture-`this` indirection for adapters' settings getters.
    const self = this;

    // Inline post-processor — handles aozora notation in regular notes.
    this.registerMarkdownPostProcessor(
      createInlinePostprocessor(this.#engine, {
        get enabled() {
          return self.settings.enableInlineProcessor;
        },
      }),
    );

    // Frontmatter `afm: true` adapter — runs first (lower sortOrder
    // = higher priority in Obsidian's queue).
    this.registerMarkdownPostProcessor(
      createDocumentProcessor(
        this.#engine,
        {
          get enabled() {
            return self.settings.respectFrontmatterFlag;
          },
          get writingMode() {
            return self.settings.writingMode;
          },
          get gaijiFallback() {
            return self.settings.gaijiFallback;
          },
        },
        this.app,
      ),
      -1000,
    );

    // ```afm code-block processor.
    this.registerMarkdownCodeBlockProcessor(
      "afm",
      createCodeBlockProcessor(this.#engine, {
        get enabled() {
          return self.settings.enableCodeBlockProcessor;
        },
        get writingMode() {
          return self.settings.writingMode;
        },
        get gaijiFallback() {
          return self.settings.gaijiFallback;
        },
        get enableDiagnosticsBanner() {
          return self.settings.enableDiagnosticsBanner;
        },
      }),
    );

    // CodeMirror 6 extensions: Lezer afm extension piped through
    // @codemirror/lang-markdown is consumer-side; we register the
    // decoration ViewPlugin, the linter, and the slug completion
    // unconditionally and use a Compartment to toggle the live-
    // preview surface at runtime.
    this.registerEditorExtension([
      this.#livePreview.initial(this.settings),
      createAfmLinter(this.#engine, {
        get enabled() {
          return self.settings.enableLinter;
        },
      }),
      createAfmCompletion(),
    ]);

    // Outline pane (right sidebar). Activated via the
    // "Open afm Outline" command; we register the view type
    // unconditionally so existing layouts can re-attach it on launch.
    const engine = this.#engine;
    this.registerView(
      AFM_OUTLINE_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new AfmOutlineView(leaf, engine),
    );
    this.addCommand({
      id: "afm-open-outline",
      name: "Open afm outline",
      callback: () => {
        const existing = this.app.workspace.getLeavesOfType(AFM_OUTLINE_VIEW_TYPE);
        if (existing.length > 0) {
          this.app.workspace.revealLeaf(existing[0] as WorkspaceLeaf);
          return;
        }
        const leaf = this.app.workspace.getRightLeaf(false);
        if (leaf !== null) {
          void leaf.setViewState({ type: AFM_OUTLINE_VIEW_TYPE, active: true });
        }
      },
    });

    // afmExtension is re-exported for downstream tooling that wires
    // its own markdown() configuration.
    void afmExtension;
  }

  override async onunload(): Promise<void> {
    this.#engine?.dispose();
  }

  async loadSettings(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<AfmSettings>) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.applySettings();
  }

  /**
   * Re-apply settings to live components: reconfigure the live-
   * preview compartment, trigger preview rerenders so the writing-
   * mode / gaiji-fallback changes show up without a doc reload.
   */
  applySettings(): void {
    // Live-preview compartment refresh in every open markdown view.
    this.app.workspace.iterateAllLeaves((leaf: { view?: unknown }) => {
      const view = leaf.view as MarkdownView | undefined;
      const editor = view?.editor;
      const cm = (editor as unknown as { cm?: { dispatch?: (tx: unknown) => void } } | undefined)
        ?.cm;
      if (cm?.dispatch !== undefined) {
        cm.dispatch({ effects: this.#livePreview.reconfigure(this.settings) });
      }
      const previewMode = (
        view as unknown as { previewMode?: { rerender?: (full: boolean) => void } } | undefined
      )?.previewMode;
      if (previewMode?.rerender !== undefined) {
        previewMode.rerender(true);
      }
    });
  }
}
