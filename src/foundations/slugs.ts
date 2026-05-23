// Aozora annotation slug catalogue.
//
// Slugs are the conventional payload strings inside ［＃…］ in the
// 青空文庫 corpus. The VS Code plugin (aozora-tools) ships a half-
// width emmet table that expands shorthand like `kp` → `改ページ`
// and surfaces a popup of canonical slugs when the user opens an
// annotation. We mirror that catalogue here and feed it into the
// CodeMirror 6 autocomplete extension (see
// `src/adapters/completion-extension.ts`).
//
// Source of truth for the slug spelling: `aozora-spec`'s annotation
// taxonomy. We keep a plain TS catalogue (no Wasm round-trip)
// because completion runs on every keystroke — the latency budget
// (~5 ms) doesn't tolerate an FFI hop.

export interface AfmSlug {
  /** ASCII / kana shorthand the user can type to summon this slug. */
  readonly aliases: readonly string[];
  /** Canonical full-width payload (no surrounding ［＃ ］). */
  readonly slug: string;
  /** One-line summary surfaced in the completion item's detail. */
  readonly description: string;
  /** Coarse grouping for completion ordering / icon hints. */
  readonly group: SlugGroup;
}

export type SlugGroup = "break" | "alignment" | "container" | "annotation" | "ruby";

export const AFM_SLUGS: readonly AfmSlug[] = Object.freeze([
  // --- Page / section breaks ---
  {
    aliases: ["kp", "改ページ", "page-break"],
    slug: "改ページ",
    description: "ページ区切り (page break)",
    group: "break",
  },
  {
    aliases: ["kc", "改丁"],
    slug: "改丁",
    description: "改丁 (forced odd-page break)",
    group: "break",
  },
  {
    aliases: ["km", "改見開き"],
    slug: "改見開き",
    description: "改見開き (forced spread break)",
    group: "break",
  },

  // --- Indent containers ---
  {
    aliases: ["ind2", "2字下げ", "ここから２字下げ"],
    slug: "ここから２字下げ",
    description: "2-em indent block opens",
    group: "container",
  },
  {
    aliases: ["ind3", "3字下げ", "ここから３字下げ"],
    slug: "ここから３字下げ",
    description: "3-em indent block opens",
    group: "container",
  },
  {
    aliases: ["ind4", "4字下げ", "ここから４字下げ"],
    slug: "ここから４字下げ",
    description: "4-em indent block opens",
    group: "container",
  },
  {
    aliases: ["inde", "字下げ終わり", "ここで字下げ終わり"],
    slug: "ここで字下げ終わり",
    description: "Indent block closes",
    group: "container",
  },

  // --- Alignment ---
  {
    aliases: ["align-end", "地付き", "地付き終わり"],
    slug: "地付き",
    description: "Right (vertical: bottom) align",
    group: "alignment",
  },

  // --- Frame / box (keigakomi) ---
  {
    aliases: ["box", "keigakomi", "ここから罫囲み"],
    slug: "ここから罫囲み",
    description: "Boxed (罫囲み) block opens",
    group: "container",
  },
  {
    aliases: ["box-end", "ここで罫囲み終わり"],
    slug: "ここで罫囲み終わり",
    description: "Boxed block closes",
    group: "container",
  },

  // --- Warichu (split annotation) ---
  {
    aliases: ["wari", "warichu", "ここから割り注"],
    slug: "ここから割り注",
    description: "Warichu (split-line note) opens",
    group: "container",
  },
  {
    aliases: ["wari-end", "ここで割り注終わり"],
    slug: "ここで割り注終わり",
    description: "Warichu closes",
    group: "container",
  },

  // --- Bouten / decorative ---
  {
    aliases: ["bouten", "傍点", "に傍点"],
    slug: "に傍点",
    description: "Apply bouten emphasis to the preceding ｢…｣ phrase",
    group: "annotation",
  },
  {
    aliases: ["bouten-goma", "ゴマ点"],
    slug: "にゴマ傍点",
    description: "Goma (sesame) bouten",
    group: "annotation",
  },
  {
    aliases: ["bouten-circle", "丸傍点"],
    slug: "に丸傍点",
    description: "Open-circle bouten",
    group: "annotation",
  },

  // --- Ruby (heuristic; wraps the preceding ｢…｣ phrase) ---
  {
    aliases: ["ruby", "ふりがな"],
    slug: "「」のルビ「」",
    description: "Ruby annotation template (replace 「」 with base / reading)",
    group: "ruby",
  },
]);

/** Quick lookup by alias. Returns the first matching slug or undefined. */
export function findSlugByAlias(alias: string): AfmSlug | undefined {
  for (const slug of AFM_SLUGS) {
    if (slug.aliases.includes(alias)) {
      return slug;
    }
  }
  return undefined;
}

/** Filter the catalogue by a fuzzy prefix match against any alias. */
export function filterSlugs(query: string): AfmSlug[] {
  if (query.length === 0) {
    return [...AFM_SLUGS];
  }
  const lowered = query.toLowerCase();
  return AFM_SLUGS.filter((s) => s.aliases.some((a) => a.toLowerCase().includes(lowered)));
}
