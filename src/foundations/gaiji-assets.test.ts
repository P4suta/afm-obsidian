import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BundledGaijiAssetSource,
  GaijiAssetCache,
  type GaijiAssetSource,
  type GaijiKey,
  NoopGaijiAssetSource,
} from "./gaiji-assets";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("NoopGaijiAssetSource", () => {
  it("returns null for every lookup", async () => {
    const src = new NoopGaijiAssetSource();
    expect(await src.load({ codepoint: "U+1234" })).toBeNull();
    expect(await src.load({ mencode: "1-94-32" })).toBeNull();
  });
});

describe("BundledGaijiAssetSource", () => {
  function makeAdapter(files: Record<string, Uint8Array>) {
    return {
      async exists(path: string) {
        return Object.hasOwn(files, path);
      },
      async readBinary(path: string): Promise<ArrayBuffer> {
        const bytes = files[path];
        if (bytes === undefined) {
          throw new Error(`missing ${path}`);
        }
        // Cast through Uint8Array's generic ArrayBuffer slot.
        return bytes.buffer.slice(0) as ArrayBuffer;
      },
    };
  }

  it("loads bytes from <pluginDir>/assets/gaiji/<codepoint>.png", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const src = new BundledGaijiAssetSource(
      makeAdapter({ "/plug/assets/gaiji/1234.png": bytes }),
      "/plug",
    );
    const got = await src.load({ codepoint: "U+1234" });
    expect(got).not.toBeNull();
    expect(Array.from(got as Uint8Array)).toEqual([1, 2, 3]);
  });

  it("loads bytes from <pluginDir>/assets/gaiji/<mencode>.png", async () => {
    const bytes = new Uint8Array([9]);
    const src = new BundledGaijiAssetSource(
      makeAdapter({ "/plug/assets/gaiji/1-94-32.png": bytes }),
      "/plug",
    );
    const got = await src.load({ mencode: "1-94-32" });
    expect(got).not.toBeNull();
    expect(Array.from(got as Uint8Array)).toEqual([9]);
  });

  it("returns null when the file does not exist", async () => {
    const src = new BundledGaijiAssetSource(makeAdapter({}), "/plug");
    expect(await src.load({ codepoint: "U+1234" })).toBeNull();
  });

  it("returns null for keys with no usable identifier", async () => {
    const src = new BundledGaijiAssetSource(makeAdapter({}), "/plug");
    expect(await src.load({})).toBeNull();
    expect(await src.load({ codepoint: "" })).toBeNull();
    expect(await src.load({ mencode: "" })).toBeNull();
  });

  it("matches the codepoint case-insensitively (U+ABCD == U+abcd)", async () => {
    const bytes = new Uint8Array([0xab]);
    const src = new BundledGaijiAssetSource(
      makeAdapter({ "/plug/assets/gaiji/abcd.png": bytes }),
      "/plug",
    );
    const a = await src.load({ codepoint: "U+ABCD" });
    const b = await src.load({ codepoint: "U+abcd" });
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
  });
});

describe("GaijiAssetCache", () => {
  function fakeUrlFor(_blob: Blob): string {
    return `blob:fake-${Math.random().toString(36).slice(2, 10)}`;
  }

  it("memoises identical keys (one source.load per cache hit)", async () => {
    const calls: GaijiKey[] = [];
    const fakeSource: GaijiAssetSource = {
      async load(key) {
        calls.push(key);
        return new Uint8Array([1]);
      },
    };
    vi.spyOn(URL, "createObjectURL").mockImplementation(fakeUrlFor as never);
    const revoked: string[] = [];
    const cache = new GaijiAssetCache(fakeSource, 8, (u) => {
      revoked.push(u);
    });
    const a = await cache.resolve({ codepoint: "U+1234" });
    const b = await cache.resolve({ codepoint: "U+1234" });
    expect(a).toBe(b);
    expect(calls).toHaveLength(1);
    cache.dispose();
    expect(revoked).toContain(a);
  });

  it("treats codepoint case differences as the same cache entry", async () => {
    const fakeSource: GaijiAssetSource = {
      async load() {
        return new Uint8Array([2]);
      },
    };
    vi.spyOn(URL, "createObjectURL").mockImplementation(fakeUrlFor as never);
    const cache = new GaijiAssetCache(fakeSource);
    const a = await cache.resolve({ codepoint: "U+abcd" });
    const b = await cache.resolve({ codepoint: "U+ABCD" });
    expect(a).toBe(b);
    cache.dispose();
  });

  it("returns null when source.load returns null and does not cache", async () => {
    const fakeSource: GaijiAssetSource = {
      async load() {
        return null;
      },
    };
    const cache = new GaijiAssetCache(fakeSource);
    expect(await cache.resolve({ codepoint: "U+1234" })).toBeNull();
    expect(await cache.resolve({ codepoint: "U+1234" })).toBeNull();
    cache.dispose();
  });
});
