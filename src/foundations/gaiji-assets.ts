// Gaiji image asset loader.
//
// When the user's Gaiji-fallback setting is set to `image`, the
// renderer needs to serve a PNG glyph for the codepoint or the
// "JIS X 0213" mencode descriptor. The 青空文庫 corpus ships a
// canonical set of these glyphs at
//   https://www.aozora.gr.jp/gaiji/ (mirrored under `gaiji/` in
//   each book's release).
//
// This loader provides a host-agnostic pipeline:
//   1. The `GaijiAssetSource` interface abstracts over where the
//      bytes come from. Two implementations ship:
//      - `BundledGaijiAssetSource`: reads from the plugin's
//        `assets/gaiji/` directory via `vault.adapter.readBinary`.
//      - `NoopGaijiAssetSource`: returns null for every key, used
//        when no asset bundle is shipped (the v0.1 default).
//   2. `GaijiAssetCache` memoises lookups so that the same glyph
//      isn't re-decoded on every render.
//   3. `resolveGaijiImageUrl` converts a gaiji descriptor (codepoint
//      or mencode) into a URL the HTML renderer can drop into an
//      `<img>` element.
//
// The renderer does NOT consume the loader directly — instead, the
// HTML renderer emits `<span data-afm-gaiji-codepoint="…">` (or
// `data-afm-gaiji-description="…"`), and the document-mode adapter
// post-processes those spans, swapping the text fallback for an
// `<img>` when the loader returns a hit.

import { LRUMap } from "./lru";

/** Stable key used to address a gaiji asset. */
export interface GaijiKey {
  /** U+XXXX codepoint string when the gaiji has a Unicode mapping. */
  readonly codepoint?: string;
  /** Mencode descriptor (e.g., "1-94-32") for JIS X 0213 gaiji. */
  readonly mencode?: string;
}

/**
 * Source of gaiji bytes. Implementations may read from the vault,
 * from an embedded bundle, or from a network mirror — the renderer
 * doesn't care.
 */
export interface GaijiAssetSource {
  /**
   * Returns the raw bytes for `key`, or null if the asset isn't
   * available. May be sync or async; callers always `await`.
   */
  load(key: GaijiKey): Promise<Uint8Array | null>;
}

/** Returns null for every lookup. Used when no bundle is shipped. */
export class NoopGaijiAssetSource implements GaijiAssetSource {
  async load(_key: GaijiKey): Promise<null> {
    return null;
  }
}

interface VaultAdapter {
  readBinary(path: string): Promise<ArrayBuffer>;
  exists(path: string): Promise<boolean>;
}

/**
 * Reads from `<plugin-dir>/assets/gaiji/<key>.png`. The plugin
 * release zip can drop PNGs into `assets/gaiji/` to enable image
 * mode; if the directory is empty, every lookup returns null and
 * the text fallback is used (same behaviour as
 * `NoopGaijiAssetSource`).
 */
export class BundledGaijiAssetSource implements GaijiAssetSource {
  readonly #adapter: VaultAdapter;
  readonly #pluginDir: string;

  constructor(adapter: VaultAdapter, pluginDir: string) {
    this.#adapter = adapter;
    this.#pluginDir = pluginDir;
  }

  async load(key: GaijiKey): Promise<Uint8Array | null> {
    const filename = filenameFor(key);
    if (filename === null) {
      return null;
    }
    const path = `${this.#pluginDir}/assets/gaiji/${filename}`;
    if (!(await this.#adapter.exists(path))) {
      return null;
    }
    const buf = await this.#adapter.readBinary(path);
    return new Uint8Array(buf);
  }
}

/**
 * In-memory cache of decoded gaiji asset URLs. The cache key is
 * the canonical `GaijiKey` JSON; values are blob URLs (kept alive
 * for the cache's lifetime).
 *
 * Capacity defaults to 256 — typical book uses dozens of unique
 * gaiji at most. LRU eviction releases blob URLs when the cache
 * fills.
 */
export class GaijiAssetCache {
  readonly #source: GaijiAssetSource;
  readonly #cache: LRUMap<string, string>;
  readonly #revoke: (url: string) => void;

  constructor(
    source: GaijiAssetSource,
    capacity: number = 256,
    revoke: (url: string) => void = revokeBlobUrl,
  ) {
    this.#source = source;
    this.#cache = new LRUMap<string, string>(capacity);
    this.#revoke = revoke;
  }

  async resolve(key: GaijiKey): Promise<string | null> {
    const cacheKey = canonicaliseKey(key);
    const cached = this.#cache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }
    const bytes = await this.#source.load(key);
    if (bytes === null) {
      return null;
    }
    // Cast through unknown to satisfy TS's BlobPart picky-ness with
    // Uint8Array<ArrayBufferLike>; runtime accepts the value verbatim.
    const url = URL.createObjectURL(
      new Blob([bytes as unknown as ArrayBuffer], { type: "image/png" }),
    );
    this.#cache.set(cacheKey, url);
    return url;
  }

  /** Release all blob URLs held by the cache. Call on plugin unload. */
  dispose(): void {
    for (const [, url] of this.#cache) {
      this.#revoke(url);
    }
    this.#cache.clear();
  }
}

function revokeBlobUrl(url: string): void {
  URL.revokeObjectURL(url);
}

function filenameFor(key: GaijiKey): string | null {
  if (typeof key.codepoint === "string" && key.codepoint.length > 0) {
    // U+1234 -> 1234.png; case-insensitive match.
    return `${key.codepoint.replace(/^U\+/i, "").toLowerCase()}.png`;
  }
  if (typeof key.mencode === "string" && key.mencode.length > 0) {
    // 1-94-32 -> 1-94-32.png (already filename-safe).
    return `${key.mencode}.png`;
  }
  return null;
}

function canonicaliseKey(key: GaijiKey): string {
  const cp = key.codepoint?.replace(/^U\+/i, "").toLowerCase() ?? "";
  const mc = key.mencode ?? "";
  return `${cp}|${mc}`;
}
