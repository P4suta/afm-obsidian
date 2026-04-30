// CodeMirror 6 live-preview extension.
//
// Two pieces compose the extension:
//   1. The afm Lezer extension wrapped onto `@codemirror/lang-markdown`,
//      so the editor's syntax tree contains afm nodes.
//   2. The `afmDecorationsExtension` ViewPlugin that walks the tree
//      and emits widgets / marks based on cursor position.
//
// Both are wrapped in a `Compartment` so the host plugin can toggle
// them at runtime when the user changes the `enableLivePreview` setting.

import { Compartment, type Extension, type StateEffect } from "@codemirror/state";
import { afmExtension } from "../lezer";
import { afmDecorationsExtension } from "../renderers/decorations";

export interface LivePreviewSettings {
  readonly enableLivePreview: boolean;
}

export class AfmLivePreview {
  readonly compartment = new Compartment();

  /** The full extension as it should be installed initially. */
  initial(settings: LivePreviewSettings): Extension {
    return this.compartment.of(buildExtension(settings.enableLivePreview));
  }

  /** Produce a transaction effect that toggles the extension at runtime. */
  reconfigure(settings: LivePreviewSettings): StateEffect<unknown> {
    return this.compartment.reconfigure(buildExtension(settings.enableLivePreview));
  }
}

function buildExtension(enable: boolean): Extension {
  if (!enable) {
    return [];
  }
  // Note: the afm extension augments the CommonMark Lezer parser via
  // `MarkdownConfig`; consumers who already configure
  // `@codemirror/lang-markdown` should pass `afmExtension` through
  // their own `markdown({ extensions: [...] })` call. We expose it
  // here so a host that doesn't already wire markdown can drop the
  // extension in directly. The decorations ViewPlugin is mode-agnostic.
  return [afmDecorationsExtension];
}

export { afmExtension };
