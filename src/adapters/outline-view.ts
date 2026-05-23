// Obsidian outline pane (ItemView).
//
// The pane subscribes to active-leaf changes, parses the front-most
// markdown file's source through the engine, and renders the IR's
// heading / container forest as a clickable list. Clicking a node
// navigates the editor to the corresponding source line.
//
// This file is a thin shell over `extractOutline` (pure function in
// `src/renderers/outline.ts`); the bulk of the logic is testable
// without the Obsidian runtime. Coverage excludes this file (like
// `livepreview-extension.ts`) because the host APIs need a real
// Obsidian process to drive.

import { type App, ItemView, MarkdownView, type TFile, type WorkspaceLeaf } from "obsidian";
import { extractOutline, type OutlineNode } from "../renderers/outline";
import type { AfmEngine } from "../worker/main-thread-bridge";

export const AFM_OUTLINE_VIEW_TYPE = "afm-outline";

export class AfmOutlineView extends ItemView {
  readonly #engine: AfmEngine;
  #lastSource = "";
  #container: HTMLElement;

  constructor(leaf: WorkspaceLeaf, engine: AfmEngine) {
    super(leaf);
    this.#engine = engine;
    this.#container = this.containerEl;
  }

  override getViewType(): string {
    return AFM_OUTLINE_VIEW_TYPE;
  }

  override getDisplayText(): string {
    return "afm Outline";
  }

  override getIcon(): string {
    return "list-tree";
  }

  override async onOpen(): Promise<void> {
    this.#container.empty();
    this.#container.addClass("afm-outline-pane");
    await this.refresh();

    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        void this.refresh();
      }),
    );
    this.registerEvent(
      this.app.vault.on("modify", () => {
        void this.refresh();
      }),
    );
  }

  override async onClose(): Promise<void> {
    // Nothing to release; events are auto-detached by Obsidian.
  }

  async refresh(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (view === null) {
      this.#renderEmpty("Open a markdown file to see its afm outline.");
      return;
    }
    const file = view.file;
    if (file === null) {
      this.#renderEmpty("No file backing the active editor.");
      return;
    }
    const source = await this.app.vault.cachedRead(file);
    if (source === this.#lastSource) {
      return; // unchanged — keep the existing tree
    }
    this.#lastSource = source;
    try {
      const { ir } = await this.#engine.renderAfm(source);
      const forest = extractOutline(ir);
      this.#renderForest(forest, file);
    } catch (err) {
      this.#renderEmpty(`afm parse failed: ${(err as Error).message}`);
    }
  }

  #renderEmpty(message: string): void {
    this.#container.empty();
    const el = this.#container.createDiv({ cls: "afm-outline-empty" });
    el.setText(message);
  }

  #renderForest(forest: readonly OutlineNode[], file: TFile): void {
    this.#container.empty();
    if (forest.length === 0) {
      this.#renderEmpty("No headings or top-level afm containers in this file.");
      return;
    }
    const list = document.createElement("ul");
    list.className = "afm-outline-list";
    for (const node of forest) {
      list.appendChild(this.#renderNode(node, file, this.app));
    }
    this.#container.appendChild(list);
  }

  #renderNode(node: OutlineNode, file: TFile, app: App): HTMLElement {
    const li = document.createElement("li");
    li.className = `afm-outline-item afm-outline-${node.kind}`;
    if (node.level >= 1 && node.level <= 6) {
      li.dataset.level = String(node.level);
    }
    const a = document.createElement("a");
    a.className = "afm-outline-label";
    a.href = "#";
    a.textContent = node.label.length > 0 ? node.label : "(empty)";
    a.addEventListener("click", (e) => {
      e.preventDefault();
      void jumpToLine(app, file, node.line);
    });
    li.appendChild(a);
    if (node.children.length > 0) {
      const sublist = document.createElement("ul");
      sublist.className = "afm-outline-list";
      for (const child of node.children) {
        sublist.appendChild(this.#renderNode(child, file, app));
      }
      li.appendChild(sublist);
    }
    return li;
  }
}

async function jumpToLine(app: App, file: TFile, line: number): Promise<void> {
  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(file, { state: { mode: "source" } });
  const view = leaf.view;
  if (view instanceof MarkdownView) {
    const editor = view.editor;
    const target = Math.max(0, line - 1);
    editor.setCursor({ line: target, ch: 0 });
    editor.scrollIntoView({ from: { line: target, ch: 0 }, to: { line: target, ch: 0 } }, true);
  }
}

/** Factory used by `main.ts` to register the view. */
export function registerOutlineView(
  app: App,
  engine: AfmEngine,
  register: (type: string, factory: (leaf: WorkspaceLeaf) => AfmOutlineView) => void,
): void {
  register(AFM_OUTLINE_VIEW_TYPE, (leaf) => new AfmOutlineView(leaf, engine));
  // The host plugin then also calls
  //   `app.workspace.getRightLeaf(false).setViewState({ type: AFM_OUTLINE_VIEW_TYPE })`
  // when the user invokes the "Open afm Outline" command (registered in main.ts).
  void app;
}
