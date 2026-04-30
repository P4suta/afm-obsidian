// IR → DocumentFragment renderer.
//
// Pure function: takes an `IRDocument` and produces a fresh
// DocumentFragment built exclusively from `document.createElement` /
// `createTextNode` / `appendChild`. Never `innerHTML`. This means:
//
//   * Zero XSS surface from rendering paths. Untrusted input never
//     bypasses the DOM API.
//   * Predictable performance: no HTML parsing roundtrip, no
//     surprises from the browser's parser quirk modes.
//   * Trivially mockable in happy-dom for unit tests.
//
// The class catalogue (AFM_CLASSES, AFM_WRAPPER, AFM_DATA_ATTRS) is
// the single source of truth for selector names; the matching CSS
// rules live in styles.css and are gated by tests/styles.test.ts.
//
// Source-line anchoring (Pillar 6)
// --------------------------------
// Top-level blocks with a `sourceLine` get a
// `data-afm-source-line="N"` attribute so the document-mode adapter
// can map post-processor calls back to slices of the rendered fragment.
// The attribute is intentionally only on the outermost element of
// each top-level block — nested blocks (e.g., paragraphs inside a
// blockquote) don't carry the anchor because the outer element's
// anchor is sufficient for the line→element index.

import { AFM_CLASSES, AFM_DATA_ATTRS } from "../foundations/classes";
import type {
  IRBlock,
  IRBlockContainer,
  IRBlockHeading,
  IRBlockTable,
  IRDocument,
  IRInline,
  IRInlineBouten,
  IRInlineDoubleRuby,
  IRInlineGaiji,
  IRInlineRuby,
  IRListItem,
  IRTableRow,
} from "../ir/types";

/** Render `doc` to a fresh `DocumentFragment`. */
export function renderHtml(doc: IRDocument): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const block of doc.blocks) {
    fragment.appendChild(renderBlock(block, /* topLevel */ true));
  }
  return fragment;
}

// ---------------------------------------------------------------------------
// Block dispatch
// ---------------------------------------------------------------------------

function renderBlock(block: IRBlock, topLevel: boolean): HTMLElement {
  let el: HTMLElement;
  switch (block.kind) {
    case "paragraph":
      el = document.createElement("p");
      appendInlines(el, block.children);
      break;
    case "heading":
      el = renderHeading(block);
      break;
    case "blockquote":
      el = document.createElement("blockquote");
      for (const child of block.children) {
        el.appendChild(renderBlock(child, /* topLevel */ false));
      }
      break;
    case "list":
      el = renderList(block.ordered, block.start, block.items);
      break;
    case "codeBlock":
      el = renderCodeBlock(block.lang, block.value);
      break;
    case "thematicBreak":
      el = document.createElement("hr");
      break;
    case "table":
      el = renderTable(block);
      break;
    case "container":
      el = renderContainer(block);
      break;
    case "pageBreak":
      el = document.createElement("div");
      el.className = AFM_CLASSES.pageBreak;
      break;
    case "sectionBreak":
      el = document.createElement("div");
      el.className = `afm-section-break afm-section-break-${block.subtype}`;
      break;
  }
  if (topLevel && block.sourceLine !== undefined) {
    el.setAttribute(AFM_DATA_ATTRS.sourceLine, String(block.sourceLine));
  }
  return el;
}

function renderHeading(block: IRBlockHeading): HTMLElement {
  const tagName = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  const el = document.createElement(tagName);
  appendInlines(el, block.children);
  return el;
}

function renderList(
  ordered: boolean,
  start: number | undefined,
  items: ReadonlyArray<IRListItem>,
): HTMLElement {
  const el = document.createElement(ordered ? "ol" : "ul");
  if (ordered && start !== undefined && start !== 1) {
    el.setAttribute("start", String(start));
  }
  for (const item of items) {
    const li = document.createElement("li");
    for (const child of item.children) {
      li.appendChild(renderBlock(child, /* topLevel */ false));
    }
    el.appendChild(li);
  }
  return el;
}

function renderCodeBlock(lang: string | undefined, value: string): HTMLElement {
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  if (lang !== undefined && lang.length > 0) {
    code.className = `language-${lang}`;
  }
  code.appendChild(document.createTextNode(value));
  pre.appendChild(code);
  return pre;
}

function renderTable(block: IRBlockTable): HTMLElement {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  thead.appendChild(renderTableRow(block.header, "th", block.align));
  table.appendChild(thead);
  if (block.rows.length > 0) {
    const tbody = document.createElement("tbody");
    for (const row of block.rows) {
      tbody.appendChild(renderTableRow(row, "td", block.align));
    }
    table.appendChild(tbody);
  }
  return table;
}

function renderTableRow(
  row: IRTableRow,
  cellTag: "th" | "td",
  align: ReadonlyArray<string>,
): HTMLElement {
  const tr = document.createElement("tr");
  row.cells.forEach((cell, i) => {
    const td = document.createElement(cellTag);
    const a = align[i];
    if (a !== undefined && a !== "default") {
      td.style.textAlign = a;
    }
    appendInlines(td, cell);
    tr.appendChild(td);
  });
  return tr;
}

function renderContainer(block: IRBlockContainer): HTMLElement {
  const el = document.createElement("div");
  const classes: string[] = [AFM_CLASSES.container];
  switch (block.subtype) {
    case "indent":
      classes.push(AFM_CLASSES.containerIndent);
      break;
    case "alignEnd":
      classes.push(AFM_CLASSES.containerAlignEnd);
      break;
    case "keigakomi":
      classes.push(AFM_CLASSES.containerKeigakomi);
      break;
    case "warichu":
      classes.push(AFM_CLASSES.containerWarichu);
      break;
  }
  el.className = classes.join(" ");
  if (block.indentLevel !== undefined) {
    el.style.setProperty("--afm-indent-level", String(block.indentLevel));
  }
  for (const child of block.children) {
    el.appendChild(renderBlock(child, /* topLevel */ false));
  }
  return el;
}

// ---------------------------------------------------------------------------
// Inline dispatch
// ---------------------------------------------------------------------------

function appendInlines(parent: ParentNode, children: ReadonlyArray<IRInline>): void {
  for (const child of children) {
    parent.appendChild(renderInline(child));
  }
}

function renderInline(node: IRInline): Node {
  switch (node.kind) {
    case "text":
      return document.createTextNode(node.value);
    case "code": {
      const el = document.createElement("code");
      el.appendChild(document.createTextNode(node.value));
      return el;
    }
    case "strong": {
      const el = document.createElement("strong");
      appendInlines(el, node.children);
      return el;
    }
    case "emphasis": {
      const el = document.createElement("em");
      appendInlines(el, node.children);
      return el;
    }
    case "link": {
      const el = document.createElement("a");
      el.setAttribute("href", node.href);
      if (node.title !== undefined) {
        el.setAttribute("title", node.title);
      }
      appendInlines(el, node.children);
      return el;
    }
    case "lineBreak":
      return node.hard ? document.createElement("br") : document.createTextNode("\n");
    case "ruby":
      return renderRuby(node);
    case "doubleRuby":
      return renderDoubleRuby(node);
    case "bouten":
      return renderBouten(node);
    case "gaiji":
      return renderGaiji(node);
    case "tcy": {
      const el = document.createElement("span");
      el.className = AFM_CLASSES.tcy;
      el.appendChild(document.createTextNode(node.text));
      return el;
    }
    case "annotation": {
      const el = document.createElement("span");
      el.className = AFM_CLASSES.annotation;
      el.appendChild(document.createTextNode(node.resolved ?? node.payload));
      return el;
    }
  }
}

function renderRuby(node: IRInlineRuby): HTMLElement {
  const ruby = document.createElement("ruby");
  appendInlines(ruby, node.base);
  const rt = document.createElement("rt");
  rt.appendChild(document.createTextNode(node.reading));
  ruby.appendChild(rt);
  return ruby;
}

function renderDoubleRuby(node: IRInlineDoubleRuby): HTMLElement {
  const ruby = document.createElement("ruby");
  ruby.className = AFM_CLASSES.doubleRuby;
  appendInlines(ruby, node.base);
  const outer = document.createElement("rt");
  outer.appendChild(document.createTextNode(node.outer));
  const inner = document.createElement("rt");
  inner.appendChild(document.createTextNode(node.inner));
  ruby.appendChild(outer);
  ruby.appendChild(inner);
  return ruby;
}

function renderBouten(node: IRInlineBouten): HTMLElement {
  const el = document.createElement("span");
  const classes: string[] = [AFM_CLASSES.bouten];
  switch (node.style) {
    case "sesame":
      classes.push(AFM_CLASSES.boutenGoma);
      break;
    case "circle":
    case "filledCircle":
    case "dot":
    case "triangle":
      // Preserve the literal style on a data-attr for CSS selection,
      // even when there's no dedicated class for that style yet.
      el.setAttribute("data-afm-bouten-style", node.style);
      break;
  }
  switch (node.position) {
    case "right":
    case "over":
      classes.push(AFM_CLASSES.boutenRight);
      break;
    case "left":
    case "under":
      classes.push(AFM_CLASSES.boutenLeft);
      break;
  }
  el.className = classes.join(" ");
  appendInlines(el, node.children);
  return el;
}

function renderGaiji(node: IRInlineGaiji): HTMLElement {
  const el = document.createElement("span");
  el.className = AFM_CLASSES.gaiji;
  if (node.codepoint !== undefined) {
    el.setAttribute("data-afm-gaiji-codepoint", node.codepoint);
  }
  if (node.description !== undefined) {
    el.setAttribute("data-afm-gaiji-description", node.description);
  }
  // Visible text picks the first available source: explicit fallback,
  // then description, then codepoint, then a placeholder. The
  // gaiji-fallback CSS modes can override via [data-afm-gaiji-mode].
  const fallback = node.fallbackText ?? node.description ?? node.codepoint ?? "〔gaiji〕";
  el.appendChild(document.createTextNode(fallback));
  return el;
}
