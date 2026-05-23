// Hand-rolled Obsidian Plugin API stub for unit tests. The real
// `obsidian` npm package only ships type declarations; the runtime
// lives inside the Obsidian Electron app, so unit tests need a
// stand-in. This stub is wider than aozora-obsidian's because
// afm-obsidian exercises `getSectionInfo`, `vault.cachedRead`, file
// modification events, and the linter/lint extension surfaces.

export class Plugin {
  app: App;
  manifest: { id: string; dir?: string; version?: string };
  data: unknown = null;
  registeredPostProcessors: ((el: HTMLElement, ctx: MarkdownPostProcessorContext) => unknown)[] =
    [];
  registeredCodeBlockProcessors: Map<
    string,
    (source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) => unknown
  > = new Map();
  registeredEditorExtensions: unknown[] = [];

  constructor(app: App, manifest: { id: string; dir?: string; version?: string }) {
    this.app = app;
    this.manifest = manifest;
  }

  registerMarkdownCodeBlockProcessor(
    lang: string,
    fn: (source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) => unknown,
  ): void {
    this.registeredCodeBlockProcessors.set(lang, fn);
  }

  registerMarkdownPostProcessor(
    fn: (el: HTMLElement, ctx: MarkdownPostProcessorContext) => unknown,
    _sortOrder?: number,
  ): void {
    this.registeredPostProcessors.push(fn);
  }

  registerEditorExtension(ext: unknown): void {
    this.registeredEditorExtensions.push(ext);
  }

  registerExtensions(_exts: readonly string[], _viewType: string): void {}

  registerEvent(_eventRef: unknown): void {}

  addSettingTab(_tab: unknown): void {}

  addCommand(_cmd: unknown): void {}

  async loadData(): Promise<unknown> {
    return this.data;
  }

  async saveData(payload: unknown): Promise<void> {
    this.data = payload;
  }
}

export class PluginSettingTab {
  containerEl: HTMLElement;

  constructor(_app: App, _plugin: Plugin) {
    this.containerEl = document.createElement("div");
  }

  display(): void {}
  hide(): void {}
}

interface DropdownStub {
  addOption(value: string, label: string): DropdownStub;
  setValue(value: string): DropdownStub;
  onChange(handler: (value: string) => unknown): DropdownStub;
}

interface ToggleStub {
  setValue(value: boolean): ToggleStub;
  onChange(handler: (value: boolean) => unknown): ToggleStub;
}

interface TextAreaStub {
  setPlaceholder(value: string): TextAreaStub;
  setValue(value: string): TextAreaStub;
  onChange(handler: (value: string) => unknown): TextAreaStub;
}

export const __settingHandlers: {
  readonly dropdown: ((value: string) => unknown)[];
  readonly toggle: ((value: boolean) => unknown)[];
  readonly textArea: ((value: string) => unknown)[];
} = {
  dropdown: [],
  toggle: [],
  textArea: [],
};

export function __resetSettingHandlers(): void {
  __settingHandlers.dropdown.length = 0;
  __settingHandlers.toggle.length = 0;
  __settingHandlers.textArea.length = 0;
}

function makeDropdownStub(): DropdownStub {
  const stub: DropdownStub = {
    addOption: () => stub,
    setValue: () => stub,
    onChange: (handler) => {
      __settingHandlers.dropdown.push(handler);
      return stub;
    },
  };
  return stub;
}

function makeToggleStub(): ToggleStub {
  const stub: ToggleStub = {
    setValue: () => stub,
    onChange: (handler) => {
      __settingHandlers.toggle.push(handler);
      return stub;
    },
  };
  return stub;
}

function makeTextAreaStub(): TextAreaStub {
  const stub: TextAreaStub = {
    setPlaceholder: () => stub,
    setValue: () => stub,
    onChange: (handler) => {
      __settingHandlers.textArea.push(handler);
      return stub;
    },
  };
  return stub;
}

export class Setting {
  constructor(public containerEl: HTMLElement) {}
  setName(_name: string): this {
    return this;
  }
  setDesc(_desc: string): this {
    return this;
  }
  setHeading(): this {
    return this;
  }
  addDropdown(cb: (dd: DropdownStub) => unknown): this {
    cb(makeDropdownStub());
    return this;
  }
  addToggle(cb: (tg: ToggleStub) => unknown): this {
    cb(makeToggleStub());
    return this;
  }
  addTextArea(cb: (ta: TextAreaStub) => unknown): this {
    cb(makeTextAreaStub());
    return this;
  }
}

export class MarkdownRenderChild {
  containerEl: HTMLElement;
  constructor(containerEl: HTMLElement) {
    this.containerEl = containerEl;
  }
  onload(): void {}
  onunload(): void {}
}

export interface MarkdownSectionInformation {
  text: string;
  lineStart: number;
  lineEnd: number;
}

export interface MarkdownPostProcessorContext {
  docId: string;
  sourcePath: string;
  frontmatter: Record<string, unknown> | null | undefined;
  addChild(child: MarkdownRenderChild): void;
  getSectionInfo(el: HTMLElement): MarkdownSectionInformation | null;
}

export interface TFile {
  readonly path: string;
  readonly name: string;
  readonly extension: string;
  readonly stat: { mtime: number; ctime: number; size: number };
}

export type EventRef = { detach(): void };

export interface DataAdapter {
  readBinary(path: string): Promise<ArrayBuffer>;
  exists(path: string): Promise<boolean>;
}

export interface Vault {
  readonly adapter: DataAdapter;
  cachedRead(file: TFile): Promise<string>;
  getAbstractFileByPath(path: string): TFile | null;
  on(event: "modify", cb: (file: TFile) => void): EventRef;
  off(event: "modify", cb: (file: TFile) => void): void;
}

export interface App {
  readonly vault: Vault;
  readonly workspace: {
    iterateAllLeaves(fn: (leaf: unknown) => void): void;
    getActiveViewOfType?<T>(_type: unknown): T | null;
    getLeaf?(_split?: boolean): WorkspaceLeaf;
    getRightLeaf?(_split?: boolean): WorkspaceLeaf;
    on?(event: string, cb: (...args: unknown[]) => void): EventRef;
  };
}

// ItemView / WorkspaceLeaf / MarkdownView are needed by
// `outline-view.ts` import paths even though no test imports that
// file directly. Provide minimal class stubs so module resolution
// succeeds.

export class WorkspaceLeaf {
  readonly view: unknown = null;
  async openFile(_file: TFile, _opts?: unknown): Promise<void> {}
  async setViewState(_state: unknown): Promise<void> {}
}

export class ItemView {
  readonly app: App;
  readonly containerEl: HTMLElement;
  constructor(public leaf: WorkspaceLeaf) {
    this.app = {} as App;
    this.containerEl = document.createElement("div");
  }
  registerEvent(_eventRef: unknown): void {}
  getViewType(): string {
    return "item";
  }
  getDisplayText(): string {
    return "";
  }
  getIcon(): string {
    return "";
  }
}

export class MarkdownView {
  readonly file: TFile | null = null;
  readonly editor: {
    setCursor: (pos: { line: number; ch: number }) => void;
    scrollIntoView: (range: unknown, center: boolean) => void;
  } = {
    setCursor: () => {},
    scrollIntoView: () => {},
  };
}
