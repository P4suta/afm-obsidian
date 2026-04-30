// MarkdownConfig that registers all afm node types and inline parsers.
//
// This config plugs into `@codemirror/lang-markdown`'s `markdown({
// extensions: [afmExtension] })` call. It defines new syntax-tree
// nodes (so `syntaxTree(state).iterate(...)` returns `AfmRuby` etc.)
// and registers the inline parsers from `./inline.ts` so the markdown
// parser actually emits those nodes.
//
// Highlighting tags are kept conservative — afm syntax doesn't carry
// strong semantics for syntax colouring (it's content, not code), so
// we tag rubies as `meta`-like and marks as `processingInstruction`,
// which most CodeMirror themes already paint distinctly enough to be
// recognisable in live-preview source mode.

import { tags as t } from "@lezer/highlight";
import type { MarkdownConfig } from "@lezer/markdown";
import { afmInlineParsers } from "./inline";

const NODES = [
  { name: "AfmRuby", style: t.meta },
  { name: "AfmRubyBase", style: t.content },
  { name: "AfmRubyReading", style: t.annotation },
  { name: "AfmRubyMark", style: t.processingInstruction },
  { name: "AfmBouten", style: t.emphasis },
  { name: "AfmBoutenBody", style: t.strong },
  { name: "AfmBoutenMark", style: t.processingInstruction },
  { name: "AfmGaiji", style: t.atom },
  { name: "AfmGaijiPayload", style: t.atom },
  { name: "AfmGaijiMark", style: t.processingInstruction },
  { name: "AfmAnnotation", style: t.meta },
  { name: "AfmAnnotationPayload", style: t.meta },
  { name: "AfmAnnotationMark", style: t.processingInstruction },
];

export const afmExtension: MarkdownConfig = {
  defineNodes: NODES,
  parseInline: afmInlineParsers,
};
