// Public surface of the afm Lezer extension.
//
// Consumers (the live-preview adapter, the from-lezer IR walker, and
// the dual-parser cross-validation tests) import only what's
// re-exported here so the underlying file layout can change without
// breaking downstream code.

export { afmExtension } from "./config";
export { AFM_LEZER_NODE_NAMES, type AfmLezerNodeName, afmInlineParsers } from "./inline";
