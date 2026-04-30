// Worker entry point. Loaded only inside a dedicated Worker context;
// never imported on the main thread.
//
// Currently empty: afm-wasm isn't bundled yet, so the
// `MainThreadFallbackEngine` covers all paths. Once Stage 0 lands,
// this file:
//
//   1. Parses messages per `./protocol.ts`.
//   2. On `init`, calls `init(wasmBytes)` from the wasm-bindgen glue.
//   3. On `renderAfm` / `renderAozoraOnly`, invokes the corresponding
//      WASM export and posts the IR / HTML / diagnostics back.
//   4. On `abort`, drops queued requests for the named id.
//
// The skeleton is left in place so build tooling (`esbuild
// --bundle --format=esm`) can target it as a Worker entry without
// extra plumbing.

import type { WorkerRequest, WorkerResponse } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  // Until afm-wasm is wired in, surface every request as "not ready".
  const response: WorkerResponse = {
    id: req.id,
    tag: "error",
    message: "afm-wasm Worker is not yet bundled; falling back to main-thread engine",
  };
  self.postMessage(response);
});
