// Typed RPC protocol between the main thread and the afm-wasm Worker.
//
// Both sides import this module so the message shapes stay in lock-
// step. Each request carries an `id`, an `op` discriminator, and any
// payload; responses share the `id` and add a `tag` of either
// `result`, `error`, or `aborted`.
//
// The Worker is currently optional — `main-thread-bridge.ts` falls
// back to an in-process `AfmEngine` when Worker spawn fails (e.g.,
// on Obsidian Mobile in some configurations) — so this protocol is
// the contract for the *fast path* and not yet a hard runtime
// dependency.

export type RequestId = number;

export interface InitRequest {
  readonly id: RequestId;
  readonly op: "init";
  readonly wasmBytes: ArrayBuffer;
}

export interface RenderAfmRequest {
  readonly id: RequestId;
  readonly op: "renderAfm";
  readonly source: string;
  readonly options?: { readonly aozoraEnabled?: boolean; readonly sourceLineAnchors?: boolean };
}

export interface RenderAozoraOnlyRequest {
  readonly id: RequestId;
  readonly op: "renderAozoraOnly";
  readonly text: string;
}

export interface AbortRequest {
  readonly id: RequestId;
  readonly op: "abort";
  readonly target: RequestId;
}

export type WorkerRequest = InitRequest | RenderAfmRequest | RenderAozoraOnlyRequest | AbortRequest;

export interface ReadyResponse {
  readonly id: RequestId;
  readonly tag: "ready";
}

export interface ResultResponse {
  readonly id: RequestId;
  readonly tag: "result";
  /** Serialised IR document; passes through structured-clone. */
  readonly ir: unknown;
  readonly html: string;
  readonly diagnostics: ReadonlyArray<unknown>;
}

export interface ErrorResponse {
  readonly id: RequestId;
  readonly tag: "error";
  readonly message: string;
}

export interface AbortedResponse {
  readonly id: RequestId;
  readonly tag: "aborted";
}

export type WorkerResponse = ReadyResponse | ResultResponse | ErrorResponse | AbortedResponse;
