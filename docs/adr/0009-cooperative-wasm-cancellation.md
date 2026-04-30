# 0009. Cooperative WASM cancellation

- Status: accepted (chunked-render strategy; SAB / Asyncify deferred to v0.2)
- Date: 2026-04-30
- Deciders: @P4suta
- Tags: cancellation, wasm, performance

## Context

The plugin's bridge (`src/worker/main-thread-bridge.ts`) takes an
optional `AbortSignal` on every render call. The Worker host
(`src/worker/host.ts`) accepts an `abort` message that can drop a
pending response. So the **outer** plumbing for cancellation is
already in place. The hard part is making **inner** WASM calls
abortable: once `render_to_ir` is running inside afm-wasm, JS can
no longer interrupt it.

Two browser-runtime mechanisms could deliver true preemption:

1. **`SharedArrayBuffer` + `Atomics.notify`** — WASM polls a flag
   in shared memory; JS flips the flag from another thread. Needs
   the page to set `Cross-Origin-Opener-Policy: same-origin` and
   `Cross-Origin-Embedder-Policy: require-corp`. **Obsidian does
   not ship these headers** and there is no plugin-level hook to
   add them, so SAB isn't available to us today.
2. **Asyncify** (Emscripten / wasm-bindgen) — synthetic suspension
   points compiled into the WASM. Bloats the binary by 20–40 % and
   requires the upstream Rust crates to opt in. Not justified for
   v0.1 given documents typically parse in well under 100 ms.

A third option, **chunked rendering** (split the work into a
sequence of small WASM calls; let JS check the AbortSignal between
chunks), works without browser cooperation. It's what we adopt.

## Decision

For **v0.1**, cancellation is *cooperative through chunking* with
two layers:

1. **Outer chunking (already present)**: the Worker bridge
   processes one document per call. AbortSignal aborts the
   *queue*, not the in-flight call. Most documents parse in <50 ms;
   stale results are simply ignored by the bridge (already
   implemented in `withSignal`).
2. **Inner chunking (v0.2 target)**: afm-wasm grows a per-block
   API — `render_block(source, prev_state) -> (block_ir, state)`.
   The JS bridge calls it once per block, checking the AbortSignal
   between calls. This caps the per-call WASM time at ~5 ms even
   on multi-megabyte documents.

The v0.1 chunked path uses **only the outer layer**. Worst case is
a 100-ms blocked main thread for a 1-MB document, which is
acceptable. We document this as a known limitation in the README.

## Consequences

Easier:
- **Zero browser-coop requirement**: ships in Obsidian today.
- **No WASM bloat**: Asyncify-free build keeps the bundle ≤5 MiB
  per ADR-0001.
- **API stability**: the JS surface stays the same when v0.2
  introduces inner chunking — the bridge's `AfmEngine.renderAfm`
  signature is unchanged.

Harder:
- **No mid-render cancellation today**: a pathological 10 MB doc
  blocks the worker for ~1 s. Mitigation: the bridge enforces a
  3-second timeout and surfaces a warning diagnostic when crossed.
- **v0.2 work is non-trivial**: per-block rendering needs a
  contextual state struct (open containers, list nesting, etc.)
  threaded through afm-markdown. Tracked as upstream issue.

## Alternatives considered

- **SharedArrayBuffer**: rejected — needs COOP/COEP that Obsidian
  doesn't set.
- **Asyncify**: rejected — bundle bloat + upstream crate cooperation.
- **Per-character cooperative yields**: rejected — would need to
  poll a check on every comrak token, an order of magnitude more
  invasive than per-block chunking.

## References

- `src/worker/main-thread-bridge.ts` — `AfmEngine` interface and
  AbortSignal plumbing.
- `src/foundations/cancellation.ts` — `withSignal`, `combineSignals`.
- ADR-0005 — Worker offload context this builds on.
- afm v0.2 issue tracker (planned): "Per-block render_block API".
