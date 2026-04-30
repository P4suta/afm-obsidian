import { describe, expect, it } from "vitest";
import { nonNull, uintAt } from "./invariant";

describe("nonNull", () => {
  it("returns the value unchanged when defined", () => {
    expect(nonNull(42, "x")).toBe(42);
    expect(nonNull("hello", "y")).toBe("hello");
    expect(nonNull(0, "zero")).toBe(0);
    expect(nonNull("", "empty")).toBe("");
  });

  it("returns null when the value is null (undefined is the only sentinel)", () => {
    expect(nonNull<string | null>(null, "n")).toBeNull();
  });

  it("throws with the named descriptor when the value is undefined", () => {
    expect(() => nonNull(undefined, "missing-thing")).toThrow(/missing-thing/);
    expect(() => nonNull(undefined, "missing-thing")).toThrow(/invariant violated/);
  });
});

describe("uintAt", () => {
  it("returns the element at a valid index", () => {
    const buf = new Uint32Array([1, 2, 3]);
    expect(uintAt(buf, 0)).toBe(1);
    expect(uintAt(buf, 2)).toBe(3);
  });

  it("returns 0 for an out-of-range index", () => {
    const buf = new Uint32Array([10, 20]);
    expect(uintAt(buf, 5)).toBe(0);
    expect(uintAt(buf, -1)).toBe(0);
  });

  it("works with Int32Array as well", () => {
    const buf = new Int32Array([5, -3]);
    expect(uintAt(buf, 0)).toBe(5);
    expect(uintAt(buf, 1)).toBe(-3);
    expect(uintAt(buf, 99)).toBe(0);
  });
});
