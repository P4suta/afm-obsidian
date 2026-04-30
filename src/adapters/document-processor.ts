// Frontmatter-flagged whole-document afm mode.
//
// Triggered when a note's frontmatter has `afm: true` (or the
// settings-configured frontmatter key). Each block-level post-
// processor call for an afm-flagged file resolves its slice from a
// per-file pre-rendered fragment, which is computed lazily on the
// first call and invalidated on `vault.modify`.
//
// See plan Pillar 6 for the full design rationale (block-level
// post-processor calls vs full-document parsing for container
// constructs spanning blocks).

import type { App, MarkdownPostProcessor, MarkdownPostProcessorContext, TFile } from "obsidian";
import { AFM_DATA_ATTRS, AFM_WRAPPER } from "../foundations/classes";
import { hash64 } from "../foundations/hash";
import { LRUMap } from "../foundations/lru";
import type { AfmEngine } from "../worker/main-thread-bridge";

interface Settings {
  readonly enabled: boolean;
  readonly writingMode: "horizontal" | "vertical";
  readonly gaijiFallback: "image" | "description" | "codepoint";
}

interface FileEntry {
  readonly hash: bigint;
  readonly fragment: DocumentFragment;
  readonly lineIndex: ReadonlyMap<number, Element[]>;
}

const FRONTMATTER_KEY = "afm";

export function createDocumentProcessor(
  engine: AfmEngine,
  settings: Settings,
  app: App,
  cacheCapacity: number = 32,
): MarkdownPostProcessor {
  const cache = new LRUMap<string, FileEntry>(cacheCapacity);

  return async (el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> => {
    if (!settings.enabled) {
      return;
    }
    const fm = ctx.frontmatter;
    if (
      fm === null ||
      fm === undefined ||
      typeof fm !== "object" ||
      (fm as Record<string, unknown>)[FRONTMATTER_KEY] !== true
    ) {
      return;
    }
    const sourcePath = ctx.sourcePath;
    if (sourcePath.length === 0) {
      return;
    }
    const file = app.vault.getAbstractFileByPath(sourcePath) as TFile | null;
    if (file === null) {
      return;
    }
    const entry = await ensureEntry(file, cache, app, engine, settings);
    const info = ctx.getSectionInfo(el);
    const lineStart = info?.lineStart ?? 0;
    const elements = entry.lineIndex.get(lineStart);
    if (elements === undefined || elements.length === 0) {
      return;
    }
    el.empty();
    for (const child of elements) {
      el.appendChild(child.cloneNode(true));
    }
  };
}

async function ensureEntry(
  file: TFile,
  cache: LRUMap<string, FileEntry>,
  app: App,
  engine: AfmEngine,
  settings: Settings,
): Promise<FileEntry> {
  const cached = cache.get(file.path);
  const source = await app.vault.cachedRead(file);
  const hash = hash64(source);
  if (cached !== undefined && cached.hash === hash) {
    return cached;
  }
  const { html } = await engine.renderAfm(source);
  const wrapper = document.createElement("div");
  wrapper.className = `${AFM_WRAPPER.document} ${
    settings.writingMode === "vertical"
      ? AFM_WRAPPER.modifierVertical
      : AFM_WRAPPER.modifierHorizontal
  }`;
  wrapper.setAttribute(AFM_DATA_ATTRS.gaijiMode, settings.gaijiFallback);
  wrapper.appendChild(html);

  const lineIndex = buildLineIndex(wrapper);
  const fragment = document.createDocumentFragment();
  fragment.appendChild(wrapper);
  const entry: FileEntry = { hash, fragment, lineIndex };
  cache.set(file.path, entry);
  return entry;
}

function buildLineIndex(root: HTMLElement): ReadonlyMap<number, Element[]> {
  const out = new Map<number, Element[]>();
  for (const el of Array.from(
    root.querySelectorAll<HTMLElement>(`[${AFM_DATA_ATTRS.sourceLine}]`),
  )) {
    const v = el.getAttribute(AFM_DATA_ATTRS.sourceLine);
    if (v === null) {
      continue;
    }
    const line = Number.parseInt(v, 10);
    if (!Number.isFinite(line)) {
      continue;
    }
    const list = out.get(line);
    if (list === undefined) {
      out.set(line, [el]);
    } else {
      list.push(el);
    }
  }
  return out;
}
