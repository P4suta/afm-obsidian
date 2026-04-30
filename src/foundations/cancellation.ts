// AbortSignal plumbing helpers used by the worker bridge and the
// document-mode async pipeline. Every async public API in the plugin
// takes an optional `signal: AbortSignal` and threads it through the
// helpers here so cancellation propagates from the editor view's
// update lifecycle down to in-flight WASM render requests.

const ABORT_REASON_DEFAULT = "operation cancelled";

export class AbortError extends Error {
  override readonly name = "AbortError";
  override readonly cause: unknown;
  constructor(message: string = ABORT_REASON_DEFAULT, cause?: unknown) {
    super(message);
    this.cause = cause;
  }
}

/** Throw if the signal is already aborted. No-op for `undefined`. */
export function ensureNotAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new AbortError(`signal aborted: ${describeReason(signal.reason)}`, signal.reason);
  }
}

/**
 * Race `work` against `signal.abort`. If the signal aborts before
 * `work` resolves, the returned promise rejects with `AbortError`.
 * Otherwise it forwards `work`'s resolution / rejection unchanged.
 *
 * Note: `withSignal` does NOT cooperatively cancel `work`; it just
 * stops awaiting it. Callers that own a cancellable computation
 * (e.g., a Worker request) should also forward the signal to that
 * computation so resources are released promptly.
 */
export function withSignal<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  if (signal === undefined) {
    return work();
  }
  if (signal.aborted) {
    return Promise.reject(
      new AbortError(
        `signal aborted before start: ${describeReason(signal.reason)}`,
        signal.reason,
      ),
    );
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = (): void => {
      // unreachable: addEventListener is `once: true`, and
      // removeEventListener fires from the work-resolution paths
      // before the abort handler can run twice. Guarded anyway so
      // the code is robust to runtime quirks (mostly tested envs).
      /* istanbul ignore if -- @preserve */
      if (settled) {
        return;
      }
      settled = true;
      reject(new AbortError(`signal aborted: ${describeReason(signal.reason)}`, signal.reason));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    work().then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        if (settled) {
          return;
        }
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Combine multiple `AbortSignal`s into one that aborts as soon as
 * any input aborts. `undefined` entries are ignored. If every input
 * is `undefined`, returns `undefined` (caller can skip wiring).
 *
 * We deliberately ignore the platform `AbortSignal.any` (Baseline
 * 2024) and always use the manual composition below: happy-dom's
 * implementation is broken (it dereferences `this.abort` on the
 * synthetic instance), and the cost of the manual variant is
 * negligible — one allocation per call. Keeping a single code path
 * also keeps the fallback behaviour test-covered in production.
 */
export function combineSignals(
  signals: ReadonlyArray<AbortSignal | undefined>,
): AbortSignal | undefined {
  const real = signals.filter((s): s is AbortSignal => s !== undefined);
  if (real.length === 0) {
    return undefined;
  }
  if (real.length === 1) {
    return real[0];
  }
  const controller = new AbortController();
  for (const s of real) {
    if (s.aborted) {
      controller.abort(s.reason);
      return controller.signal;
    }
    s.addEventListener(
      "abort",
      () => {
        controller.abort(s.reason);
      },
      { once: true },
    );
  }
  return controller.signal;
}

// Exported only for unit tests; the abort path covers most reason
// shapes naturally, but a direct call is the cleanest way to assert
// the undefined / cyclic fallbacks.
export function describeReason(reason: unknown): string {
  if (reason === undefined) {
    return ABORT_REASON_DEFAULT;
  }
  if (reason instanceof Error) {
    return reason.message;
  }
  if (typeof reason === "string") {
    return reason;
  }
  try {
    return JSON.stringify(reason);
  } catch {
    return ABORT_REASON_DEFAULT;
  }
}
