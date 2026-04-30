// Validator that turns the `unknown` JS object emitted by the
// afm-wasm crate (via `serde-wasm-bindgen`) into a fully-typed
// `IRDocument`. The validator is intentionally minimal — no zod /
// io-ts — because the producer is internal (we ship the WASM bytes
// in the same repo) and full schema enforcement would add bundle
// weight and runtime cost for no upside.
//
// Each validator throws `IRValidationError` with a path string when
// it encounters an unexpected shape. Tests in `from-wasm.test.ts`
// exercise every error branch with deliberately-malformed inputs.
//
// Once the afm-wasm crate exposes its real serde shape, this file's
// only job is to mirror that shape. No business logic.
//
// Style note
// ----------
// Optional fields are added via conditional spreads
// (`...(value !== undefined && { value })`) rather than via a helper
// or post-construction mutation, because `exactOptionalPropertyTypes:
// true` distinguishes "absent" from "present-with-undefined" and
// rejects the latter on most of our IR interfaces.

import type {
  BoutenPosition,
  BoutenStyle,
  ContainerKind,
  DiagnosticLevel,
  IRBlock,
  IRDiagnostic,
  IRDocument,
  IRInline,
  IRListItem,
  IRTableRow,
  SectionBreakKind,
  SourceRange,
  TableAlign,
} from "./types";
import { mkRange } from "./types";

export class IRValidationError extends Error {
  override readonly name = "IRValidationError";
  readonly path: string;
  constructor(path: string, detail: string) {
    super(`IR validation failed at ${path}: ${detail}`);
    this.path = path;
  }
}

export function fromWasm(input: unknown): IRDocument {
  return validateDocument(input, "$");
}

function validateDocument(value: unknown, path: string): IRDocument {
  const obj = expectObject(value, path);
  const blocks = expectArray(obj.blocks, `${path}.blocks`).map((b, i) =>
    validateBlock(b, `${path}.blocks[${i}]`),
  );
  const diagnostics = expectArray(obj.diagnostics, `${path}.diagnostics`).map((d, i) =>
    validateDiagnostic(d, `${path}.diagnostics[${i}]`),
  );
  return { blocks, diagnostics };
}

function rangeAndLineSpread(
  range: SourceRange | undefined,
  sourceLine: number | undefined,
): { range?: SourceRange; sourceLine?: number } {
  return {
    ...(range !== undefined && { range }),
    ...(sourceLine !== undefined && { sourceLine }),
  };
}

function rangeSpread(range: SourceRange | undefined): { range?: SourceRange } {
  return range !== undefined ? { range } : {};
}

function validateBlock(value: unknown, path: string): IRBlock {
  const obj = expectObject(value, path);
  const kind = expectString(obj.kind, `${path}.kind`);
  const range = optRange(obj.range, `${path}.range`);
  const sourceLine = optInt(obj.sourceLine, `${path}.sourceLine`);
  const tail = rangeAndLineSpread(range, sourceLine);

  switch (kind) {
    case "paragraph":
      return {
        kind: "paragraph",
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        ...tail,
      };
    case "heading": {
      const level = expectInt(obj.level, `${path}.level`);
      if (level < 1 || level > 6) {
        throw new IRValidationError(`${path}.level`, `must be 1..6, got ${level}`);
      }
      return {
        kind: "heading",
        level: level as 1 | 2 | 3 | 4 | 5 | 6,
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        ...tail,
      };
    }
    case "blockquote":
      return {
        kind: "blockquote",
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateBlock(c, `${path}.children[${i}]`),
        ),
        ...tail,
      };
    case "list": {
      const start = optInt(obj.start, `${path}.start`);
      return {
        kind: "list",
        ordered: expectBoolean(obj.ordered, `${path}.ordered`),
        items: expectArray(obj.items, `${path}.items`).map((it, i) =>
          validateListItem(it, `${path}.items[${i}]`),
        ),
        ...(start !== undefined && { start }),
        ...tail,
      };
    }
    case "codeBlock": {
      const lang = optString(obj.lang, `${path}.lang`);
      return {
        kind: "codeBlock",
        value: expectString(obj.value, `${path}.value`),
        ...(lang !== undefined && { lang }),
        ...tail,
      };
    }
    case "thematicBreak":
      return { kind: "thematicBreak", ...tail };
    case "table":
      return {
        kind: "table",
        header: validateTableRow(obj.header, `${path}.header`),
        rows: expectArray(obj.rows, `${path}.rows`).map((r, i) =>
          validateTableRow(r, `${path}.rows[${i}]`),
        ),
        align: expectArray(obj.align, `${path}.align`).map((a, i) =>
          validateAlign(a, `${path}.align[${i}]`),
        ),
        ...tail,
      };
    case "container": {
      const indentLevel = optInt(obj.indentLevel, `${path}.indentLevel`);
      return {
        kind: "container",
        subtype: validateContainerKind(obj.subtype, `${path}.subtype`),
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateBlock(c, `${path}.children[${i}]`),
        ),
        ...(indentLevel !== undefined && { indentLevel }),
        ...tail,
      };
    }
    case "pageBreak":
      return { kind: "pageBreak", ...tail };
    case "sectionBreak":
      return {
        kind: "sectionBreak",
        subtype: validateSectionBreakKind(obj.subtype, `${path}.subtype`),
        ...tail,
      };
    default:
      throw new IRValidationError(`${path}.kind`, `unknown block kind: ${kind}`);
  }
}

function validateInline(value: unknown, path: string): IRInline {
  const obj = expectObject(value, path);
  const kind = expectString(obj.kind, `${path}.kind`);
  const range = optRange(obj.range, `${path}.range`);
  const tail = rangeSpread(range);
  switch (kind) {
    case "text":
      return { kind: "text", value: expectString(obj.value, `${path}.value`), ...tail };
    case "code":
      return { kind: "code", value: expectString(obj.value, `${path}.value`), ...tail };
    case "strong":
      return {
        kind: "strong",
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        ...tail,
      };
    case "emphasis":
      return {
        kind: "emphasis",
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        ...tail,
      };
    case "link": {
      const title = optString(obj.title, `${path}.title`);
      return {
        kind: "link",
        href: expectString(obj.href, `${path}.href`),
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        ...(title !== undefined && { title }),
        ...tail,
      };
    }
    case "lineBreak":
      return { kind: "lineBreak", hard: expectBoolean(obj.hard, `${path}.hard`), ...tail };
    case "ruby":
      return {
        kind: "ruby",
        base: expectArray(obj.base, `${path}.base`).map((c, i) =>
          validateInline(c, `${path}.base[${i}]`),
        ),
        reading: expectString(obj.reading, `${path}.reading`),
        explicit: expectBoolean(obj.explicit, `${path}.explicit`),
        ...tail,
      };
    case "doubleRuby":
      return {
        kind: "doubleRuby",
        base: expectArray(obj.base, `${path}.base`).map((c, i) =>
          validateInline(c, `${path}.base[${i}]`),
        ),
        outer: expectString(obj.outer, `${path}.outer`),
        inner: expectString(obj.inner, `${path}.inner`),
        ...tail,
      };
    case "bouten":
      return {
        kind: "bouten",
        children: expectArray(obj.children, `${path}.children`).map((c, i) =>
          validateInline(c, `${path}.children[${i}]`),
        ),
        style: validateBoutenStyle(obj.style, `${path}.style`),
        position: validateBoutenPosition(obj.position, `${path}.position`),
        ...tail,
      };
    case "gaiji": {
      const codepoint = optString(obj.codepoint, `${path}.codepoint`);
      const description = optString(obj.description, `${path}.description`);
      const fallbackText = optString(obj.fallbackText, `${path}.fallbackText`);
      return {
        kind: "gaiji",
        ...(codepoint !== undefined && { codepoint }),
        ...(description !== undefined && { description }),
        ...(fallbackText !== undefined && { fallbackText }),
        ...tail,
      };
    }
    case "tcy":
      return { kind: "tcy", text: expectString(obj.text, `${path}.text`), ...tail };
    case "annotation": {
      const resolved = optString(obj.resolved, `${path}.resolved`);
      return {
        kind: "annotation",
        payload: expectString(obj.payload, `${path}.payload`),
        ...(resolved !== undefined && { resolved }),
        ...tail,
      };
    }
    default:
      throw new IRValidationError(`${path}.kind`, `unknown inline kind: ${kind}`);
  }
}

function validateDiagnostic(value: unknown, path: string): IRDiagnostic {
  const obj = expectObject(value, path);
  const level = expectString(obj.level, `${path}.level`);
  if (level !== "info" && level !== "warn" && level !== "error") {
    throw new IRValidationError(`${path}.level`, `unknown level: ${level}`);
  }
  const range = optRange(obj.range, `${path}.range`);
  const code = optString(obj.code, `${path}.code`);
  return {
    level: level as DiagnosticLevel,
    message: expectString(obj.message, `${path}.message`),
    ...(code !== undefined && { code }),
    ...(range !== undefined && { range }),
  };
}

function validateTableRow(value: unknown, path: string): IRTableRow {
  const obj = expectObject(value, path);
  const cells = expectArray(obj.cells, `${path}.cells`).map((cell, ci) =>
    expectArray(cell, `${path}.cells[${ci}]`).map((inline, ii) =>
      validateInline(inline, `${path}.cells[${ci}][${ii}]`),
    ),
  );
  const range = optRange(obj.range, `${path}.range`);
  return { cells, ...(range !== undefined && { range }) };
}

function validateListItem(value: unknown, path: string): IRListItem {
  const obj = expectObject(value, path);
  const children = expectArray(obj.children, `${path}.children`).map((b, i) =>
    validateBlock(b, `${path}.children[${i}]`),
  );
  const range = optRange(obj.range, `${path}.range`);
  return { children, ...(range !== undefined && { range }) };
}

// ---------------------------------------------------------------------------
// Scalar / enum validators
// ---------------------------------------------------------------------------

function validateAlign(value: unknown, path: string): TableAlign {
  const v = expectString(value, path);
  if (v !== "left" && v !== "center" && v !== "right" && v !== "default") {
    throw new IRValidationError(path, `unknown table alignment: ${v}`);
  }
  return v as TableAlign;
}

function validateBoutenStyle(value: unknown, path: string): BoutenStyle {
  const v = expectString(value, path);
  if (v !== "sesame" && v !== "circle" && v !== "filledCircle" && v !== "dot" && v !== "triangle") {
    throw new IRValidationError(path, `unknown bouten style: ${v}`);
  }
  return v as BoutenStyle;
}

function validateBoutenPosition(value: unknown, path: string): BoutenPosition {
  const v = expectString(value, path);
  if (v !== "over" && v !== "under" && v !== "right" && v !== "left") {
    throw new IRValidationError(path, `unknown bouten position: ${v}`);
  }
  return v as BoutenPosition;
}

function validateContainerKind(value: unknown, path: string): ContainerKind {
  const v = expectString(value, path);
  if (v !== "indent" && v !== "alignEnd" && v !== "keigakomi" && v !== "warichu") {
    throw new IRValidationError(path, `unknown container kind: ${v}`);
  }
  return v as ContainerKind;
}

function validateSectionBreakKind(value: unknown, path: string): SectionBreakKind {
  const v = expectString(value, path);
  if (v !== "改丁" && v !== "改見開き" && v !== "改ページ") {
    throw new IRValidationError(path, `unknown section-break kind: ${v}`);
  }
  return v as SectionBreakKind;
}

// ---------------------------------------------------------------------------
// Primitive expectations
// ---------------------------------------------------------------------------

function expectObject(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new IRValidationError(path, `expected object, got ${describe(value)}`);
  }
  return value as Record<string, unknown>;
}

function expectArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new IRValidationError(path, `expected array, got ${describe(value)}`);
  }
  return value;
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new IRValidationError(path, `expected string, got ${describe(value)}`);
  }
  return value;
}

function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new IRValidationError(path, `expected boolean, got ${describe(value)}`);
  }
  return value;
}

function expectInt(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new IRValidationError(path, `expected integer, got ${describe(value)}`);
  }
  return value;
}

function optString(value: unknown, path: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return expectString(value, path);
}

function optInt(value: unknown, path: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return expectInt(value, path);
}

function optRange(value: unknown, path: string): SourceRange | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const obj = expectObject(value, path);
  const from = expectInt(obj.from, `${path}.from`);
  const to = expectInt(obj.to, `${path}.to`);
  return mkRange(from, to);
}

function describe(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  return typeof value;
}
