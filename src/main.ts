import { Plugin } from "obsidian";
import { type AfmSettings, AfmSettingTab, DEFAULT_SETTINGS } from "./settings";

export default class AfmPlugin extends Plugin {
  settings!: AfmSettings;

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new AfmSettingTab(this.app, this));

    this.registerMarkdownPostProcessor((el, ctx) => {
      // TODO(afm-obsidian#1): walk text nodes for afm sentinels and
      // delegate to the bundled WASM parser. ADR-0001 records the
      // contract.
      void el;
      void ctx;
    });
  }

  override async onunload(): Promise<void> {
    // Nothing to tear down yet — registerMarkdownPostProcessor is
    // automatically released when the plugin unloads.
  }

  async loadSettings(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS, ...(await this.loadData()) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
