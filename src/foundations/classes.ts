// Centralised CSS class catalogue mirroring afm-markdown's HTML
// renderer output. Source of truth on the Rust side:
//   /home/yasunobu/projects/afm/crates/afm-markdown/src/test_support.rs (AFM_CLASSES)
// Source of truth for the matching CSS rules:
//   /home/yasunobu/projects/afm/crates/afm-book/theme/afm-{horizontal,vertical}.css
//
// `tests/styles.test.ts` reads this catalogue and asserts every class
// has at least one rule in `styles.css`. afm-markdown ships a similar
// gate (`tests/css_class_contract.rs`); keeping a parallel JS-side
// gate ensures the renderer and the bundled CSS stay in lock-step.

export const AFM_CLASSES = {
  alignEnd: "afm-align-end",
  annotation: "afm-annotation",
  bouten: "afm-bouten",
  boutenGoma: "afm-bouten-goma",
  boutenLeft: "afm-bouten-left",
  boutenRight: "afm-bouten-right",
  container: "afm-container",
  containerAlignEnd: "afm-container-align-end",
  containerIndent: "afm-container-indent",
  containerKeigakomi: "afm-container-keigakomi",
  containerWarichu: "afm-container-warichu",
  doubleRuby: "afm-double-ruby",
  gaiji: "afm-gaiji",
  indent: "afm-indent",
  kaeriten: "afm-kaeriten",
  pageBreak: "afm-page-break",
  sectionBreak: "afm-section-break",
  tcy: "afm-tcy",
  warichu: "afm-warichu",
} as const;

export type AfmClassName = (typeof AFM_CLASSES)[keyof typeof AFM_CLASSES];

export const ALL_AFM_CLASSES: readonly AfmClassName[] = Object.freeze(Object.values(AFM_CLASSES));

// Wrapper / modifier classes applied to plugin-rendered containers.
// These are NOT in afm-markdown's output (Obsidian-side concerns).
export const AFM_WRAPPER = {
  container: "afm",
  document: "afm-document",
  fallback: "afm--fallback",
  modifierHorizontal: "afm--horizontal",
  modifierVertical: "afm--vertical",
  diagnosticsBanner: "afm-diagnostics",
} as const;

// Data attributes set on rendered containers; used by stylesheet
// selectors to switch gaiji rendering modes and by the document
// processor to map blocks back to source lines.
export const AFM_DATA_ATTRS = {
  gaijiMode: "data-afm-gaiji-mode",
  sourceLine: "data-afm-source-line",
} as const;
