// Inline post-processor: walks Obsidian's already-rendered preview
// DOM, finds text nodes containing afm sentinels, and replaces those
// nodes with afm-rendered fragments.
//
// The post-processor is per-block (Obsidian calls us once per
// markdown block). For each block we:
//   1. Query candidate text-bearing elements (`p`, `li`, `h1..h6`,
//      etc.) — Obsidian wraps the rendered DOM in those.
//   2. Walk text nodes via `TreeWalker(NodeFilter.SHOW_TEXT)`.
//   3. Screen each text node with the cached Aho-Corasick matcher
//      (Pillar 3). Most nodes have no sentinels; the screen is
//      O(n) with negligible constants and short-circuits.
//   4. For nodes that hit, render via the engine's aozora-only path
//      and splice the produced fragment in via `replaceWith`.
//
// The renderer here is the engine's `renderAozoraOnly`, NOT
// `renderAfm`, because the markdown side has already been parsed by
// Obsidian — re-running it would double-interpret things like
// asterisks inside text nodes.

import type { MarkdownPostProcessor } from "obsidian";
import { getAfmSentinelMatcher } from "../foundations/aho-corasick";
import { LRUMap } from "../foundations/lru";
import type { AfmEngine } from "../worker/main-thread-bridge";

const CANDIDATE_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th";

interface Settings {
  readonly enabled: boolean;
}

/**
 * Build a markdown post-processor that splices afm rendering into
 * inline text nodes. The cache is per-processor instance so unloads
 * release it without manual bookkeeping.
 */
export function createInlinePostprocessor(
  engine: AfmEngine,
  settings: Settings,
  cacheCapacity: number = 256,
): MarkdownPostProcessor {
  const matcher = getAfmSentinelMatcher();
  const cache = new LRUMap<string, DocumentFragment>(cacheCapacity);

  return async (root: HTMLElement): Promise<void> => {
    if (!settings.enabled) {
      return;
    }
    const blocks = root.matches(CANDIDATE_SELECTOR)
      ? [root]
      : Array.from(root.querySelectorAll<HTMLElement>(CANDIDATE_SELECTOR));
    for (const block of blocks) {
      await transformBlock(block, engine, matcher, cache);
    }
  };
}

async function transformBlock(
  block: HTMLElement,
  engine: AfmEngine,
  matcher: ReturnType<typeof getAfmSentinelMatcher>,
  cache: LRUMap<string, DocumentFragment>,
): Promise<void> {
  const candidates = collectAfmTextNodes(block, matcher);
  for (const node of candidates) {
    const text = node.data;
    let fragment = cache.get(text);
    if (fragment === undefined) {
      const result = await engine.renderAozoraOnly(text);
      // Strip the outer <p> wrapper that the markdown engine wraps
      // around any single-paragraph input — we're splicing into an
      // existing block, not creating a new one.
      const paragraph = result.html.querySelector("p");
      const stripped = document.createDocumentFragment();
      if (paragraph !== null) {
        while (paragraph.firstChild !== null) {
          stripped.appendChild(paragraph.firstChild);
        }
      } else {
        while (result.html.firstChild !== null) {
          stripped.appendChild(result.html.firstChild);
        }
      }
      cache.set(text, stripped);
      fragment = stripped;
    }
    // The cached fragment is consumed on each use; clone for replacement.
    const clone = fragment.cloneNode(true) as DocumentFragment;
    node.replaceWith(clone);
  }
}

function collectAfmTextNodes(
  root: HTMLElement,
  matcher: ReturnType<typeof getAfmSentinelMatcher>,
): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null = walker.nextNode();
  while (n !== null) {
    const text = n as Text;
    if (matcher.screen(text.data)) {
      out.push(text);
    }
    n = walker.nextNode();
  }
  return out;
}
