// Plugin settings: persisted shape, defaults, and a `PluginSettingTab`.
//
// The shape is widened from the original 3-field placeholder to
// cover every adapter's runtime knob. Each field has a sensible
// default that lets the plugin do something useful out of the box.
//
// Why one flat object: Obsidian's `loadData()` / `saveData()` round-
// trip simple JSON-shaped values; a flat record avoids merge
// ambiguity when fields are added in later releases.

import { type App, PluginSettingTab, Setting } from "obsidian";
import type AfmPlugin from "./main";

export type WritingMode = "horizontal" | "vertical";
export type GaijiFallback = "image" | "description" | "codepoint";
export type BoutenStyleSetting = "sesame" | "circle" | "filledCircle" | "dot" | "triangle";

export interface AfmSettings {
  writingMode: WritingMode;
  enableInlineProcessor: boolean;
  enableCodeBlockProcessor: boolean;
  respectFrontmatterFlag: boolean;
  enableLivePreview: boolean;
  enableLinter: boolean;
  enableDiagnosticsBanner: boolean;
  gaijiFallback: GaijiFallback;
  boutenStyle: BoutenStyleSetting;
}

export const DEFAULT_SETTINGS: AfmSettings = {
  writingMode: "horizontal",
  enableInlineProcessor: true,
  enableCodeBlockProcessor: true,
  respectFrontmatterFlag: true,
  enableLivePreview: true,
  enableLinter: true,
  enableDiagnosticsBanner: true,
  gaijiFallback: "description",
  boutenStyle: "sesame",
};

export class AfmSettingTab extends PluginSettingTab {
  plugin: AfmPlugin;

  constructor(app: App, plugin: AfmPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Aozora Flavored Markdown" });

    new Setting(containerEl)
      .setName("Writing mode")
      .setDesc(
        "Default writing mode for rendered afm content (horizontal: 横書き, vertical: 縦書き).",
      )
      .addDropdown((dd) =>
        dd
          .addOption("horizontal", "Horizontal (横書き)")
          .addOption("vertical", "Vertical (縦書き)")
          .setValue(this.plugin.settings.writingMode)
          .onChange(async (v) => {
            this.plugin.settings.writingMode = v as WritingMode;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Inline post-processor")
      .setDesc("Render aozora notation inside ordinary markdown notes.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableInlineProcessor).onChange(async (v) => {
          this.plugin.settings.enableInlineProcessor = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("```afm code block processor")
      .setDesc("Render fenced ```afm blocks through the full afm pipeline.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableCodeBlockProcessor).onChange(async (v) => {
          this.plugin.settings.enableCodeBlockProcessor = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Frontmatter `afm: true` mode")
      .setDesc("Treat notes whose frontmatter sets `afm: true` as full afm documents.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.respectFrontmatterFlag).onChange(async (v) => {
          this.plugin.settings.respectFrontmatterFlag = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Live preview decorations")
      .setDesc("Decorate afm syntax in the live-preview editor (cursor-aware).")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableLivePreview).onChange(async (v) => {
          this.plugin.settings.enableLivePreview = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Linter (gutter diagnostics)")
      .setDesc("Show afm parser diagnostics in the editor gutter.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableLinter).onChange(async (v) => {
          this.plugin.settings.enableLinter = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Diagnostics banner in preview")
      .setDesc("Append a collapsible diagnostics summary below afm-rendered blocks.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableDiagnosticsBanner).onChange(async (v) => {
          this.plugin.settings.enableDiagnosticsBanner = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Gaiji fallback")
      .setDesc("How to render JIS X 0213 / 第3水準 codepoints unsupported by the rendering font.")
      .addDropdown((dd) =>
        dd
          .addOption("image", "Show as image (PNG glyph)")
          .addOption("description", "Show description in 〔…〕 brackets")
          .addOption("codepoint", "Show codepoint (U+XXXX)")
          .setValue(this.plugin.settings.gaijiFallback)
          .onChange(async (v) => {
            this.plugin.settings.gaijiFallback = v as GaijiFallback;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Bouten style")
      .setDesc("Default bouten (傍点) glyph style.")
      .addDropdown((dd) =>
        dd
          .addOption("sesame", "Sesame (ゴマ点) — default")
          .addOption("circle", "Circle (○)")
          .addOption("filledCircle", "Filled circle (●)")
          .addOption("dot", "Dot (・)")
          .addOption("triangle", "Triangle (△)")
          .setValue(this.plugin.settings.boutenStyle)
          .onChange(async (v) => {
            this.plugin.settings.boutenStyle = v as BoutenStyleSetting;
            await this.plugin.saveSettings();
          }),
      );
  }
}
