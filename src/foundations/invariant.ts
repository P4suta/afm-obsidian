// Tiny invariant helpers used across foundations.
//
// `expect()` (named to avoid clashing with vitest's expect at point of
// import) takes a possibly-undefined value and a descriptor; throws
// with the descriptor if the value is undefined. This replaces stray
// `!` non-null assertions with a single, named, type-safe operation
// — biome's `noNonNullAssertion` rule stays on at error level
// because every access is documented.

export function nonNull<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`invariant violated: ${name} was undefined`);
  }
  return value;
}

/** As `nonNull` but for typed-array element accesses where bounds are
 * mathematically guaranteed; returns 0 if the index is out of range
 * (equivalent to the runtime behaviour without `noUncheckedIndexedAccess`). */
export function uintAt(buf: Uint32Array | Int32Array, idx: number): number {
  return buf[idx] ?? 0;
}
