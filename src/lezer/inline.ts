// afm inline parsers for the @lezer/markdown extension.
//
// These parsers add Ruby / Bouten / Gaiji / Annotation / TCY nodes
// to the Lezer markdown parse tree. They follow the same shape as
// `@lezer/markdown`'s built-in Strikethrough parser:
//   * The parser is dispatched only when its trigger code-unit
//     matches `next`.
//   * It performs a bounded forward scan to find the closing
//     sequence; if the scan fails, it returns -1 so the next
//     parser can try.
//   * On success, it builds an `Element` (with children spanning
//     base / mark sub-ranges) and calls `cx.addElement(elt)`,
//     returning the element's end offset.
//
// Constructions
// -------------
// Ruby (explicit):  ｜ + base + 《 + reading + 》
// Bouten:           《《 + text + 》》  (4 fence chars total)
// Gaiji:            ※［＃ + payload + ］
// Annotation:       ［＃ + payload + ］  (also serves as fallback for unknown afm directives)
//
// All character checks operate on UTF-16 code units; afm sentinels
// are all in the BMP so this is safe.

import type { InlineContext, InlineParser } from "@lezer/markdown";

// Code units (BMP).
const CC_KEY = 0xff5c; // ｜
const CC_DBL_OPEN = 0x300a; // 《
const CC_DBL_CLOSE = 0x300b; // 》
const CC_BRACKET_OPEN = 0xff3b; // ［
const CC_HASH = 0xff03; // ＃
const CC_BRACKET_CLOSE = 0xff3d; // ］
const CC_ASTERIX_REF = 0x203b; // ※
const CC_LF = 0x0a;

const SCAN_LIMIT_RUBY = 64;
const SCAN_LIMIT_BOUTEN = 256;
const SCAN_LIMIT_ANNOTATION = 256;

/** Locate the next occurrence of `code` in [from, to). Stops at LF. */
function indexOfCode(cx: InlineContext, code: number, from: number, to: number): number {
  for (let i = from; i < to; i++) {
    const ch = cx.char(i);
    if (ch === CC_LF) {
      return -1;
    }
    if (ch === code) {
      return i;
    }
  }
  return -1;
}

// ｜base《reading》  →  Ruby{ RubyBase, RubyMark "《", RubyReading, RubyMark "》" }
const rubyExplicit: InlineParser = {
  name: "AfmRuby",
  parse(cx, next, pos) {
    if (next !== CC_KEY) {
      return -1;
    }
    const limit = Math.min(cx.end, pos + SCAN_LIMIT_RUBY);
    const open = indexOfCode(cx, CC_DBL_OPEN, pos + 1, limit);
    if (open < 0 || open === pos + 1) {
      return -1; // need a non-empty base
    }
    const close = indexOfCode(cx, CC_DBL_CLOSE, open + 1, limit);
    if (close < 0 || close === open + 1) {
      return -1; // need a non-empty reading
    }
    const elt = cx.elt("AfmRuby", pos, close + 1, [
      cx.elt("AfmRubyMark", pos, pos + 1),
      cx.elt("AfmRubyBase", pos + 1, open),
      cx.elt("AfmRubyMark", open, open + 1),
      cx.elt("AfmRubyReading", open + 1, close),
      cx.elt("AfmRubyMark", close, close + 1),
    ]);
    return cx.addElement(elt);
  },
};

// 《《text》》  →  Bouten { BoutenMark "《《", text…, BoutenMark "》》" }
const bouten: InlineParser = {
  name: "AfmBouten",
  parse(cx, next, pos) {
    if (next !== CC_DBL_OPEN || cx.char(pos + 1) !== CC_DBL_OPEN) {
      return -1;
    }
    const limit = Math.min(cx.end, pos + SCAN_LIMIT_BOUTEN);
    // Find the next "》》" pair within limit.
    for (let i = pos + 2; i < limit - 1; i++) {
      const ch = cx.char(i);
      if (ch === CC_LF) {
        return -1;
      }
      if (ch === CC_DBL_CLOSE && cx.char(i + 1) === CC_DBL_CLOSE) {
        if (i === pos + 2) {
          return -1; // empty bouten body
        }
        const elt = cx.elt("AfmBouten", pos, i + 2, [
          cx.elt("AfmBoutenMark", pos, pos + 2),
          cx.elt("AfmBoutenBody", pos + 2, i),
          cx.elt("AfmBoutenMark", i, i + 2),
        ]);
        return cx.addElement(elt);
      }
    }
    return -1;
  },
};

// ※［＃payload］  →  Gaiji { GaijiMark "※［＃", payload, GaijiMark "］" }
const gaiji: InlineParser = {
  name: "AfmGaiji",
  parse(cx, next, pos) {
    if (
      next !== CC_ASTERIX_REF ||
      cx.char(pos + 1) !== CC_BRACKET_OPEN ||
      cx.char(pos + 2) !== CC_HASH
    ) {
      return -1;
    }
    const limit = Math.min(cx.end, pos + SCAN_LIMIT_ANNOTATION);
    const close = indexOfCode(cx, CC_BRACKET_CLOSE, pos + 3, limit);
    if (close < 0 || close === pos + 3) {
      return -1;
    }
    const elt = cx.elt("AfmGaiji", pos, close + 1, [
      cx.elt("AfmGaijiMark", pos, pos + 3),
      cx.elt("AfmGaijiPayload", pos + 3, close),
      cx.elt("AfmGaijiMark", close, close + 1),
    ]);
    return cx.addElement(elt);
  },
};

// ［＃payload］  →  Annotation
// Comes after Gaiji so the longer "※［＃" prefix wins on its trigger.
const annotation: InlineParser = {
  name: "AfmAnnotation",
  parse(cx, next, pos) {
    if (next !== CC_BRACKET_OPEN || cx.char(pos + 1) !== CC_HASH) {
      return -1;
    }
    const limit = Math.min(cx.end, pos + SCAN_LIMIT_ANNOTATION);
    const close = indexOfCode(cx, CC_BRACKET_CLOSE, pos + 2, limit);
    if (close < 0 || close === pos + 2) {
      return -1;
    }
    const elt = cx.elt("AfmAnnotation", pos, close + 1, [
      cx.elt("AfmAnnotationMark", pos, pos + 2),
      cx.elt("AfmAnnotationPayload", pos + 2, close),
      cx.elt("AfmAnnotationMark", close, close + 1),
    ]);
    return cx.addElement(elt);
  },
};

export const afmInlineParsers: readonly InlineParser[] = [rubyExplicit, bouten, gaiji, annotation];

/**
 * Stable list of Lezer node names produced by the afm extension.
 * Renderers and decoration plugins query these by name (no
 * NodeType lookup at module init time).
 */
export const AFM_LEZER_NODE_NAMES = [
  "AfmRuby",
  "AfmRubyBase",
  "AfmRubyReading",
  "AfmRubyMark",
  "AfmBouten",
  "AfmBoutenBody",
  "AfmBoutenMark",
  "AfmGaiji",
  "AfmGaijiPayload",
  "AfmGaijiMark",
  "AfmAnnotation",
  "AfmAnnotationPayload",
  "AfmAnnotationMark",
] as const;

export type AfmLezerNodeName = (typeof AFM_LEZER_NODE_NAMES)[number];
