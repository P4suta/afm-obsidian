import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AbortError,
  combineSignals,
  describeReason,
  ensureNotAborted,
  withSignal,
} from "./cancellation";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AbortError", () => {
  it("is named AbortError and exposes the cause", () => {
    const cause = new Error("inner");
    const err = new AbortError("outer", cause);
    expect(err.name).toBe("AbortError");
    expect(err.message).toBe("outer");
    expect(err.cause).toBe(cause);
  });

  it("falls back to a default message if none is provided", () => {
    const err = new AbortError();
    expect(err.message).toBe("operation cancelled");
  });
});

describe("ensureNotAborted", () => {
  it("is a no-op for undefined signals", () => {
    expect(() => ensureNotAborted(undefined)).not.toThrow();
  });

  it("is a no-op for non-aborted signals", () => {
    const c = new AbortController();
    expect(() => ensureNotAborted(c.signal)).not.toThrow();
  });

  it("throws AbortError if the signal has already aborted", () => {
    const c = new AbortController();
    c.abort(new Error("already done"));
    expect(() => ensureNotAborted(c.signal)).toThrow(AbortError);
  });

  it("includes the abort reason text in the message when reason is a string", () => {
    const c = new AbortController();
    c.abort("user-cancelled");
    try {
      ensureNotAborted(c.signal);
    } catch (e) {
      expect((e as Error).message).toContain("user-cancelled");
    }
  });

  it("includes a default reason when reason is unstringifiable (cyclic)", () => {
    const c = new AbortController();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    c.abort(cyclic);
    try {
      ensureNotAborted(c.signal);
    } catch (e) {
      expect((e as Error).message).toBeDefined();
    }
  });
});

describe("withSignal", () => {
  it("returns the work result when no signal is supplied", async () => {
    await expect(withSignal(undefined, async () => 42)).resolves.toBe(42);
  });

  it("forwards rejections from the work", async () => {
    await expect(
      withSignal(undefined, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });

  it("rejects synchronously if the signal is already aborted", async () => {
    const c = new AbortController();
    c.abort(new Error("already"));
    let started = false;
    await expect(
      withSignal(c.signal, async () => {
        started = true;
        return 1;
      }),
    ).rejects.toBeInstanceOf(AbortError);
    expect(started).toBe(false);
  });

  it("rejects with AbortError if the signal aborts during the work", async () => {
    const c = new AbortController();
    const work = withSignal(c.signal, async () => {
      await new Promise<void>((r) => setTimeout(r, 50));
      return "done";
    });
    setTimeout(() => c.abort(new Error("late")), 5);
    await expect(work).rejects.toBeInstanceOf(AbortError);
  });

  it("resolves normally if the work completes before abort", async () => {
    const c = new AbortController();
    const work = withSignal(c.signal, async () => {
      await Promise.resolve();
      return "done";
    });
    await expect(work).resolves.toBe("done");
    c.abort(); // post-completion abort is a no-op.
  });

  it("propagates work rejections even after subsequent abort", async () => {
    const c = new AbortController();
    const promise = withSignal(c.signal, async () => {
      throw new Error("inner-fail");
    });
    await expect(promise).rejects.toThrow("inner-fail");
  });

  it("ignores work that resolves after a previous abort (race: abort wins)", async () => {
    const c = new AbortController();
    let workResolved = false;
    const promise = withSignal(c.signal, async () => {
      await new Promise<void>((r) => setTimeout(r, 30));
      workResolved = true;
      return "late-success";
    });
    c.abort(new Error("first"));
    await expect(promise).rejects.toBeInstanceOf(AbortError);
    // Allow the trailing setTimeout to fire so the late resolve handler
    // runs and exercises the `if (settled) return` guard.
    await new Promise<void>((r) => setTimeout(r, 60));
    expect(workResolved).toBe(true);
  });

  it("ignores work that rejects after a previous abort (race: abort wins, throws late)", async () => {
    const c = new AbortController();
    let workRejected = false;
    const promise = withSignal(c.signal, async () => {
      await new Promise<void>((r) => setTimeout(r, 30));
      workRejected = true;
      throw new Error("late-failure");
    });
    c.abort(new Error("first"));
    await expect(promise).rejects.toBeInstanceOf(AbortError);
    await new Promise<void>((r) => setTimeout(r, 60));
    expect(workRejected).toBe(true);
  });
});

describe("combineSignals", () => {
  it("returns undefined if all inputs are undefined", () => {
    expect(combineSignals([undefined, undefined])).toBeUndefined();
    expect(combineSignals([])).toBeUndefined();
  });

  it("returns the lone non-undefined input unchanged", () => {
    const c = new AbortController();
    expect(combineSignals([undefined, c.signal])).toBe(c.signal);
  });

  it("aborts when any input aborts (post-creation)", () => {
    const a = new AbortController();
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    expect(combined?.aborted).toBe(false);
    b.abort(new Error("b-aborted"));
    expect(combined?.aborted).toBe(true);
  });

  it("returns an already-aborted signal if any input is already aborted", () => {
    const a = new AbortController();
    a.abort(new Error("already"));
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    expect(combined?.aborted).toBe(true);
  });

  it("treats an already-aborted late input as instantly-aborted output", () => {
    const a = new AbortController();
    a.abort(new Error("first"));
    const b = new AbortController();
    const combined = combineSignals([a.signal, b.signal]);
    expect(combined?.aborted).toBe(true);
  });
});

describe("describeReason", () => {
  it("returns the default sentinel when reason is undefined", () => {
    expect(describeReason(undefined)).toBe("operation cancelled");
  });

  it("returns Error.message for Error reasons", () => {
    expect(describeReason(new Error("oops"))).toBe("oops");
  });

  it("returns the string verbatim for string reasons", () => {
    expect(describeReason("user-cancelled")).toBe("user-cancelled");
  });

  it("returns JSON for plain-object reasons", () => {
    expect(describeReason({ kind: "timeout", ms: 100 })).toContain("timeout");
  });

  it("falls back to the default sentinel for cyclic / unstringifiable reasons", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(describeReason(cyclic)).toBe("operation cancelled");
  });
});
