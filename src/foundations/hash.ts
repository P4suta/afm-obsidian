// 64-bit fast hash for cache keys and Merkle subtree identity.
//
// Implementation: cyrb64 — two interleaved 32-bit walks combined into
// a 64-bit result. Fast (~200 MB/s on V8 for short strings), well-
// distributed for short Unicode inputs, deterministic across runs.
//
// Why not xxh3-from-WASM here: this module is consumed by Layer 1
// foundations that must work *before* the WASM engine has booted
// (the worker bridge needs hashes to key its cache during init).
// A pure-TS implementation removes that bootstrap dependency. WASM
// builds will offer a faster `hash_source` for hot paths inside the
// renderer; we can swap on a per-call-site basis without changing
// the cache key shape (both produce stable 64-bit values).

const CYRB_SEED1 = 0xdeadbeef;
const CYRB_SEED2 = 0x41c6ce57;
const CYRB_MIX1 = 2654435761;
const CYRB_MIX2 = 1597334677;
const CYRB_FOLD1 = 2246822507;
const CYRB_FOLD2 = 3266489909;

export function hash64(input: string, seed = 0): bigint {
  let h1 = CYRB_SEED1 ^ seed;
  let h2 = CYRB_SEED2 ^ seed;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, CYRB_MIX1);
    h2 = Math.imul(h2 ^ ch, CYRB_MIX2);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), CYRB_FOLD1);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), CYRB_FOLD2);
  h2 = Math.imul(h2 ^ (h2 >>> 16), CYRB_FOLD1);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), CYRB_FOLD2);
  return (BigInt(h2 >>> 0) << 32n) | BigInt(h1 >>> 0);
}

// Combine two 64-bit hashes into one. Used to fold child hashes
// into a parent hash for Merkle subtree identity. xor is fine here
// because the inputs are already well-mixed, and a 64-bit shift
// preserves entropy in both halves.
export function combineHashes(a: bigint, b: bigint): bigint {
  const mask = 0xffffffffffffffffn;
  return ((a << 7n) | (a >> 57n)) ^ b ^ ((b * 0x9e3779b97f4a7c15n) & mask);
}
