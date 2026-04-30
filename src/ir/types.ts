// Typed intermediate representation (IR) for afm documents.
//
// The IR is the contract between two parsers (canonical afm-wasm and
// incremental Lezer-extended @codemirror/lang-markdown) and three
// renderers (HTML for preview, RangeSet decorations for live-preview,
// and a future semantic-tokens / outline view). See plan Pillar 1
// and Pillar 7 for the rationale.
//
// Design choices
// --------------
// * **Discriminated unions over class hierarchies.** Each node has a
//   `kind` literal-type tag; renderers use exhaustive `switch` over
//   `kind` and the type checker enforces every case is handled.
// * **Branded source ranges.** `SourceRange` is a nominal type so a
//   raw `{from, to}` cannot be confused with a `RangeSetSpec` or a
//   character offset. Constructed via `mkRange(from, to)`.
// * **Optional ranges everywhere.** Both parsers may produce nodes
//   without a source location (e.g., synthetic text inserted by the
//   Lezer extension's normalisation). The HTML renderer treats
//   missing ranges as "no source-line anchor" and skips the
//   `data-afm-source-line` attribute.
// * **Children are arrays, not nested generators.** Rendering needs
//   random access (for the RangeSet builder's binary-search position
//   updates) and the structured-clone path between Worker and main
//   thread is faster on plain arrays than iterators.
// * **No methods on IR values.** All operations are pure functions
//   in `src/ir/hash.ts`, `src/ir/from-wasm.ts`, etc. This keeps the
//   IR cheap to ship over `postMessage` (no class identity issues).

declare const SourceRangeBrand: unique symbol;

/**
 * Source range in characters, half-open [from, to). Branded to
 * prevent confusion with `RangeSet` ranges or arbitrary `{from, to}`
 * shapes elsewhere in the codebase.
 */
export type SourceRange = { from: number; to: number } & { readonly [SourceRangeBrand]: never };

export function mkRange(from: number, to: number): SourceRange {
  if (!(Number.isInteger(from) && Number.isInteger(to)) || from < 0 || to < from) {
    throw new RangeError(`mkRange: invalid bounds [${from}, ${to})`);
  }
  return { from, to } as SourceRange;
}

/**
 * Apply a translation (e.g., from a slice's local coordinates to the
 * containing document's) without mutating the input.
 */
export function shiftRange(r: SourceRange, by: number): SourceRange {
  return mkRange(r.from + by, r.to + by);
}

// ---------------------------------------------------------------------------
// Bouten / TCY / Container / SectionBreak metadata
// ---------------------------------------------------------------------------

export type BoutenStyle =
  | "sesame" //  ﹅ default 「ゴマ」
  | "circle" //  ○
  | "filledCircle" // ●
  | "dot" //    ・
  | "triangle"; // △

export type BoutenPosition = "over" | "under" | "right" | "left";

export type ContainerKind = "indent" | "alignEnd" | "keigakomi" | "warichu";

export type SectionBreakKind = "改丁" | "改見開き" | "改ページ";

export type TableAlign = "left" | "center" | "right" | "default";

export type DiagnosticLevel = "info" | "warn" | "error";

// ---------------------------------------------------------------------------
// Inline IR
// ---------------------------------------------------------------------------

export type IRInline =
  | IRInlineText
  | IRInlineStrong
  | IRInlineEmphasis
  | IRInlineCode
  | IRInlineLink
  | IRInlineLineBreak
  | IRInlineRuby
  | IRInlineDoubleRuby
  | IRInlineBouten
  | IRInlineGaiji
  | IRInlineTcy
  | IRInlineAnnotation;

export interface IRInlineText {
  readonly kind: "text";
  readonly value: string;
  readonly range?: SourceRange;
}

export interface IRInlineStrong {
  readonly kind: "strong";
  readonly children: ReadonlyArray<IRInline>;
  readonly range?: SourceRange;
}

export interface IRInlineEmphasis {
  readonly kind: "emphasis";
  readonly children: ReadonlyArray<IRInline>;
  readonly range?: SourceRange;
}

export interface IRInlineCode {
  readonly kind: "code";
  readonly value: string;
  readonly range?: SourceRange;
}

export interface IRInlineLink {
  readonly kind: "link";
  readonly href: string;
  readonly title?: string;
  readonly children: ReadonlyArray<IRInline>;
  readonly range?: SourceRange;
}

export interface IRInlineLineBreak {
  readonly kind: "lineBreak";
  readonly hard: boolean; // hardbreak vs soft
  readonly range?: SourceRange;
}

export interface IRInlineRuby {
  readonly kind: "ruby";
  readonly base: ReadonlyArray<IRInline>;
  readonly reading: string;
  readonly explicit: boolean; // ｜ marker present in source
  readonly range?: SourceRange;
}

export interface IRInlineDoubleRuby {
  readonly kind: "doubleRuby";
  readonly base: ReadonlyArray<IRInline>;
  readonly outer: string; // outer reading (top-most ruby)
  readonly inner: string; // inner reading (closer to base)
  readonly range?: SourceRange;
}

export interface IRInlineBouten {
  readonly kind: "bouten";
  readonly children: ReadonlyArray<IRInline>;
  readonly style: BoutenStyle;
  readonly position: BoutenPosition;
  readonly range?: SourceRange;
}

export interface IRInlineGaiji {
  readonly kind: "gaiji";
  readonly codepoint?: string; // U+XXXX hex string when known
  readonly description?: string; // 「魚＋花」 etc.
  readonly fallbackText?: string; // 〔…〕 representation if known
  readonly range?: SourceRange;
}

export interface IRInlineTcy {
  readonly kind: "tcy";
  readonly text: string;
  readonly range?: SourceRange;
}

export interface IRInlineAnnotation {
  readonly kind: "annotation";
  readonly payload: string; // raw text inside ［＃…］
  readonly resolved?: string; // human-friendly rendering when available
  readonly range?: SourceRange;
}

// ---------------------------------------------------------------------------
// Block IR
// ---------------------------------------------------------------------------

export interface IRTableRow {
  readonly cells: ReadonlyArray<ReadonlyArray<IRInline>>;
  readonly range?: SourceRange;
}

export interface IRListItem {
  readonly children: ReadonlyArray<IRBlock>;
  readonly range?: SourceRange;
}

export type IRBlock =
  | IRBlockParagraph
  | IRBlockHeading
  | IRBlockBlockquote
  | IRBlockList
  | IRBlockCode
  | IRBlockThematicBreak
  | IRBlockTable
  | IRBlockContainer
  | IRBlockPageBreak
  | IRBlockSectionBreak;

export interface IRBlockParagraph {
  readonly kind: "paragraph";
  readonly children: ReadonlyArray<IRInline>;
  readonly sourceLine?: number; // 1-based line of the first source line
  readonly range?: SourceRange;
}

export interface IRBlockHeading {
  readonly kind: "heading";
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly children: ReadonlyArray<IRInline>;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockBlockquote {
  readonly kind: "blockquote";
  readonly children: ReadonlyArray<IRBlock>;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockList {
  readonly kind: "list";
  readonly ordered: boolean;
  readonly start?: number; // ordered-list start number (default 1)
  readonly items: ReadonlyArray<IRListItem>;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockCode {
  readonly kind: "codeBlock";
  readonly lang?: string;
  readonly value: string;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockThematicBreak {
  readonly kind: "thematicBreak";
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockTable {
  readonly kind: "table";
  readonly header: IRTableRow;
  readonly rows: ReadonlyArray<IRTableRow>;
  readonly align: ReadonlyArray<TableAlign>;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockContainer {
  readonly kind: "container";
  readonly subtype: ContainerKind;
  readonly children: ReadonlyArray<IRBlock>;
  readonly indentLevel?: number; // 字下げ N
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockPageBreak {
  readonly kind: "pageBreak";
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

export interface IRBlockSectionBreak {
  readonly kind: "sectionBreak";
  readonly subtype: SectionBreakKind;
  readonly sourceLine?: number;
  readonly range?: SourceRange;
}

// ---------------------------------------------------------------------------
// Document & diagnostics
// ---------------------------------------------------------------------------

export interface IRDiagnostic {
  readonly level: DiagnosticLevel;
  readonly message: string;
  readonly code?: string;
  readonly range?: SourceRange;
}

export interface IRDocument {
  readonly blocks: ReadonlyArray<IRBlock>;
  readonly diagnostics: ReadonlyArray<IRDiagnostic>;
}

// ---------------------------------------------------------------------------
// Type guards / narrowing helpers
// ---------------------------------------------------------------------------

/** All inline `kind` literals — used as the exhaustiveness key for renderers. */
export const INLINE_KINDS = [
  "text",
  "strong",
  "emphasis",
  "code",
  "link",
  "lineBreak",
  "ruby",
  "doubleRuby",
  "bouten",
  "gaiji",
  "tcy",
  "annotation",
] as const;

/** All block `kind` literals. */
export const BLOCK_KINDS = [
  "paragraph",
  "heading",
  "blockquote",
  "list",
  "codeBlock",
  "thematicBreak",
  "table",
  "container",
  "pageBreak",
  "sectionBreak",
] as const;

export type InlineKind = (typeof INLINE_KINDS)[number];
export type BlockKind = (typeof BLOCK_KINDS)[number];

export function isInline(node: IRInline | IRBlock): node is IRInline {
  return (INLINE_KINDS as ReadonlyArray<string>).includes(node.kind);
}

export function isBlock(node: IRInline | IRBlock): node is IRBlock {
  return (BLOCK_KINDS as ReadonlyArray<string>).includes(node.kind);
}
