import { type App, PluginSettingTab, Setting } from "obsidian";
import type AfmPlugin from "./main";

export type WritingMode = "horizontal" | "vertical";

export interface AfmSettings {
  writingMode: WritingMode;
  enableLivePreview: boolean;
  gaijiFallback: "image" | "description" | "codepoint";
}

export const DEFAULT_SETTINGS: AfmSettings = {
  writingMode: "horizontal",
  enableLivePreview: true,
  gaijiFallback: "description",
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
      .setDesc("Default writing mode for rendered afm content.")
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
      .setName("Live preview")
      .setDesc("Decorate afm syntax in the live-preview editor as well.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.enableLivePreview).onChange(async (v) => {
          this.plugin.settings.enableLivePreview = v;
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
            this.plugin.settings.gaijiFallback = v as AfmSettings["gaijiFallback"];
            await this.plugin.saveSettings();
          }),
      );
  }
}
