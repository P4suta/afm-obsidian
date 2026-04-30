# 0005. Worker offload with cancellation propagation

- Status: accepted (deferred implementation)
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: performance, mobile, cancellation

## Context

afm-wasm is a Rust library compiled to WebAssembly. Running it on
the main thread blocks the UI for the duration of a parse — a
100-KiB document parses in ~80 ms on a typical desktop, which is
short enough to feel responsive but long enough to drop frames in
live-preview during burst typing.

A dedicated Web Worker hosts the WASM, leaving the main thread
free for DOM and 60-fps editor updates. The trade-off is structured-
clone marshalling: every request and response crosses the Worker
boundary as a serialised payload.

## Decision

Adopt a typed RPC protocol (`src/worker/protocol.ts`):

- Each request has an `id` and an `op` discriminator.
- Responses carry the `id` plus a `tag` of `result`, `error`, or
  `aborted`.
- Cancellation flows by `AbortRequest` messages. The Worker drops
  responses for cancelled ids; the WASM call itself is not
  interrupted (cooperative cancellation is a v0.2 concern).

`AfmEngine` (`src/worker/main-thread-bridge.ts`) is the public
interface. Two implementations:

1. **WasmWorkerEngine** — the production path. Spawns a Worker on
   first use, posts `init` with the WASM bytes, then forwards
   `renderAfm` / `renderAozoraOnly` calls.
2. **MainThreadFallbackEngine** — the always-available path.
   Currently the only implementation while afm-wasm isn't bundled.
   Uses the Lezer parser in-process; sufficient for inline-only
   content (the most common case).

Both implementations honour `AbortSignal` from the caller and use
`src/foundations/cancellation.ts`'s `withSignal` helper to race
work against abort.

## Consequences

Easier:
- **60 fps on large documents**: live-preview decoration and
  tipped editing share the main thread with DOM updates; WASM work
  is off-thread.
- **Identical surface across host environments**: the Lezer
  fallback ensures the plugin runs on every Obsidian platform,
  even when Worker spawn fails (mobile sandbox, content-security
  policy hiccups, etc.).

Harder:
- **structured-clone overhead**: small for our IR sizes (single
  blocks are <10 KiB), measurable for full-document mode (>1 MB).
  We mitigate via the file-level cache (Pillar 2): the marshalling
  cost is paid once per file, not per block.
- **Cooperative cancellation needs upstream support**: WASM can't
  be preempted from JS. v0.2 plan: add a yield point inside
  afm-markdown's per-block loop that polls a shared atomic.

## Alternatives considered

- **Run WASM on main thread**: rejected for big documents (frame
  drops during typing).
- **Use SharedArrayBuffer for zero-copy transfer**: rejected.
  Obsidian doesn't ship COOP/COEP headers, so SAB isn't available.

## References

- `src/worker/protocol.ts` — message shapes.
- `src/worker/main-thread-bridge.ts` — `AfmEngine` interface.
- `src/foundations/cancellation.ts` — AbortSignal plumbing.
