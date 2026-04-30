// Merkle subtree hashing for IR nodes.
//
// Every IR node maps to a stable 64-bit hash that depends only on
// the node's `kind`, its scalar payload, and the hashes of its
// children. Two structurally-identical subtrees therefore share a
// hash. This is the basis for Pillar 2's content-addressed cache:
//
//   * Block-level cache key = hash of the block's IR.
//   * File-level cache key = hash of the document's IR (all blocks).
//   * Differential rendering: when hashes match between two IR
//     versions, the renderer can skip work entirely.
//
// Hashes are NOT cryptographic. cyrb64 (see `../foundations/hash.ts`)
// has good distribution but predictable output; never use it for
// signing or anything security-sensitive.
//
// Stability guarantee
// -------------------
// The hashing function is stable across runs and across major
// browser versions: `hash64` is implemented in deterministic JS, no
// reliance on host string hashing or Map ordering. Tests in
// `hash.test.ts` enforce this with explicit fixtures.

import { combineHashes, hash64 } from "../foundations/hash";
import type {
  IRBlock,
  IRDiagnostic,
  IRDocument,
  IRInline,
  IRListItem,
  IRTableRow,
  SourceRange,
} from "./types";

const NODE_KIND_TAG = 0x01n;
const RANGE_TAG = 0x02n;
const CHILD_LIST_TAG = 0x03n;
const SCALAR_TAG = 0x04n;
const DIAGNOSTIC_TAG = 0x05n;
const DOC_TAG = 0x06n;

function tagged(tag: bigint, value: bigint): bigint {
  return combineHashes(tag, value);
}

function hashScalar(label: string, value: string | number | boolean | undefined): bigint {
  if (value === undefined) {
    return hash64(`${label}:`);
  }
  return hash64(`${label}:${typeof value}:${String(value)}`);
}

function hashRange(range: SourceRange | undefined): bigint {
  if (range === undefined) {
    return tagged(RANGE_TAG, 0n);
  }
  return tagged(RANGE_TAG, hash64(`${range.from},${range.to}`));
}

function hashList<T>(label: string, items: ReadonlyArray<T>, hasher: (item: T) => bigint): bigint {
  let acc = hash64(`${label}:n=${items.length}`);
  for (const item of items) {
    acc = combineHashes(acc, hasher(item));
  }
  return tagged(CHILD_LIST_TAG, acc);
}

// ---------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------

export function hashInline(node: IRInline): bigint {
  const kindHash = tagged(NODE_KIND_TAG, hash64(`inline:${node.kind}`));
  const rangeHash = hashRange(node.range);
  let body: bigint;
  switch (node.kind) {
    case "text":
      body = tagged(SCALAR_TAG, hash64(node.value));
      break;
    case "code":
      body = tagged(SCALAR_TAG, hash64(node.value));
      break;
    case "strong":
    case "emphasis":
      body = hashList("children", node.children, hashInline);
      break;
    case "link":
      body = combineHashes(
        combineHashes(hashScalar("href", node.href), hashScalar("title", node.title)),
        hashList("children", node.children, hashInline),
      );
      break;
    case "lineBreak":
      body = hashScalar("hard", node.hard);
      break;
    case "ruby":
      body = combineHashes(
        combineHashes(hashScalar("reading", node.reading), hashScalar("explicit", node.explicit)),
        hashList("base", node.base, hashInline),
      );
      break;
    case "doubleRuby":
      body = combineHashes(
        combineHashes(hashScalar("outer", node.outer), hashScalar("inner", node.inner)),
        hashList("base", node.base, hashInline),
      );
      break;
    case "bouten":
      body = combineHashes(
        combineHashes(hashScalar("style", node.style), hashScalar("position", node.position)),
        hashList("children", node.children, hashInline),
      );
      break;
    case "gaiji":
      body = combineHashes(
        combineHashes(
          hashScalar("codepoint", node.codepoint),
          hashScalar("description", node.description),
        ),
        hashScalar("fallback", node.fallbackText),
      );
      break;
    case "tcy":
      body = tagged(SCALAR_TAG, hash64(node.text));
      break;
    case "annotation":
      body = combineHashes(
        hashScalar("payload", node.payload),
        hashScalar("resolved", node.resolved),
      );
      break;
  }
  return combineHashes(combineHashes(kindHash, rangeHash), body);
}

// ---------------------------------------------------------------------------
// Block
// ---------------------------------------------------------------------------

function hashTableRow(row: IRTableRow): bigint {
  return combineHashes(
    hashList("cells", row.cells, (cell) => hashList("inlines", cell, hashInline)),
    hashRange(row.range),
  );
}

function hashListItem(item: IRListItem): bigint {
  return combineHashes(hashList("blocks", item.children, hashBlock), hashRange(item.range));
}

export function hashBlock(node: IRBlock): bigint {
  const kindHash = tagged(NODE_KIND_TAG, hash64(`block:${node.kind}`));
  const rangeHash = hashRange(node.range);
  const sourceLineHash = hashScalar(
    "sourceLine",
    "sourceLine" in node ? node.sourceLine : undefined,
  );
  let body: bigint;
  switch (node.kind) {
    case "paragraph":
      body = hashList("children", node.children, hashInline);
      break;
    case "heading":
      body = combineHashes(
        hashScalar("level", node.level),
        hashList("children", node.children, hashInline),
      );
      break;
    case "blockquote":
      body = hashList("children", node.children, hashBlock);
      break;
    case "list":
      body = combineHashes(
        combineHashes(hashScalar("ordered", node.ordered), hashScalar("start", node.start)),
        hashList("items", node.items, hashListItem),
      );
      break;
    case "codeBlock":
      body = combineHashes(hashScalar("lang", node.lang), tagged(SCALAR_TAG, hash64(node.value)));
      break;
    case "thematicBreak":
      body = hash64("thematicBreak");
      break;
    case "table":
      body = combineHashes(
        combineHashes(hashTableRow(node.header), hashList("rows", node.rows, hashTableRow)),
        hashList("align", node.align, (a) => hashScalar("align", a)),
      );
      break;
    case "container":
      body = combineHashes(
        combineHashes(
          hashScalar("subtype", node.subtype),
          hashScalar("indentLevel", node.indentLevel),
        ),
        hashList("children", node.children, hashBlock),
      );
      break;
    case "pageBreak":
      body = hash64("pageBreak");
      break;
    case "sectionBreak":
      body = hashScalar("subtype", node.subtype);
      break;
  }
  return combineHashes(combineHashes(combineHashes(kindHash, rangeHash), sourceLineHash), body);
}

// ---------------------------------------------------------------------------
// Diagnostics & document
// ---------------------------------------------------------------------------

export function hashDiagnostic(d: IRDiagnostic): bigint {
  return tagged(
    DIAGNOSTIC_TAG,
    combineHashes(
      combineHashes(
        combineHashes(hashScalar("level", d.level), hashScalar("code", d.code)),
        hashScalar("message", d.message),
      ),
      hashRange(d.range),
    ),
  );
}

export function hashDocument(doc: IRDocument): bigint {
  return tagged(
    DOC_TAG,
    combineHashes(
      hashList("blocks", doc.blocks, hashBlock),
      hashList("diagnostics", doc.diagnostics, hashDiagnostic),
    ),
  );
}
