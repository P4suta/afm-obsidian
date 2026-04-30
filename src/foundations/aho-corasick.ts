// Aho-Corasick multi-pattern string matcher.
//
// Used to detect afm sentinel sequences in text in O(n) with O(1)
// per character, no GC pressure, and a single linear scan that
// surfaces every pattern hit. Replaces the over-permissive regex
// `/[｜《》［＃］〔〕※〳〵「」]/` that aozora-obsidian uses; for
// our document scale (10^4+ text nodes per render) the constant-
// factor difference matters for live-preview 60fps maintenance.
//
// Reference: Aho & Corasick (1975), "Efficient string matching: an
// aid to bibliographic search", CACM 18(6).
//
// Implementation notes
// --------------------
// * `goto` is a sparse map: most states only have 1–2 outgoing
//   transitions. A flat array would waste 99 % of slots given
//   Unicode's code-point space. `Map<charcode, state>` per state
//   keeps memory tight and gives O(1) transition. Inner maps are
//   stored in a flat `Array<Map<...>>` indexed by state id, so the
//   hot path resolves transitions with one array index plus one
//   Map lookup.
// * `fail` is an `Int32Array` for cache locality during the BFS
//   build and the per-character lookup at runtime.
// * `output` precomputes the suffix-fail closure: at any state we
//   can emit *all* patterns ending here without walking the fail
//   chain. This makes `match` strictly linear.

import { nonNull } from "./invariant";

const ROOT_STATE = 0;
const NO_OUTPUT: ReadonlyArray<MatchedPattern> = Object.freeze([]);

interface MatchedPattern {
  readonly patternId: number;
  readonly length: number;
}

export interface MatchHit {
  readonly position: number; // start index of the match in the input
  readonly patternId: number;
  readonly length: number;
}

export type MatchCallback = (hit: MatchHit) => void;

export class AhoCorasick {
  // goto[state] -> map of (charcode -> targetState).
  readonly #goto: ReadonlyArray<Map<number, number>>;
  readonly #fail: Int32Array;
  // Suffix-fail closure already applied: each state lists every
  // pattern that ends here OR at any reachable suffix.
  readonly #output: ReadonlyArray<ReadonlyArray<MatchedPattern>>;
  readonly #patternCount: number;

  private constructor(
    gotoTable: ReadonlyArray<Map<number, number>>,
    fail: Int32Array,
    output: ReadonlyArray<ReadonlyArray<MatchedPattern>>,
    patternCount: number,
  ) {
    this.#goto = gotoTable;
    this.#fail = fail;
    this.#output = output;
    this.#patternCount = patternCount;
  }

  static fromPatterns(patterns: readonly string[]): AhoCorasick {
    if (patterns.length === 0) {
      throw new Error("AhoCorasick.fromPatterns: at least one pattern is required");
    }
    for (const p of patterns) {
      if (p.length === 0) {
        throw new Error("AhoCorasick.fromPatterns: empty patterns are not allowed");
      }
    }

    const gotoTable: Map<number, number>[] = [new Map()];
    const acceptingMatchAt = new Map<number, MatchedPattern>();

    // 1. Build the trie (`goto`).
    for (let id = 0; id < patterns.length; id++) {
      const pattern = nonNull(patterns[id], `patterns[${id}]`);
      let state = ROOT_STATE;
      for (let i = 0; i < pattern.length; i++) {
        const ch = pattern.charCodeAt(i);
        const transitions = nonNull(gotoTable[state], `gotoTable[${state}]`);
        const existing = transitions.get(ch);
        if (existing !== undefined) {
          state = existing;
          continue;
        }
        const created = gotoTable.length;
        transitions.set(ch, created);
        gotoTable.push(new Map());
        state = created;
      }
      // If two patterns share an accepting state we keep the longer
      // one (length break-tie); Aho-Corasick suffix output handles
      // shorter overlapping matches separately.
      const prior = acceptingMatchAt.get(state);
      if (prior === undefined || prior.length < pattern.length) {
        acceptingMatchAt.set(state, { patternId: id, length: pattern.length });
      }
    }

    const stateCount = gotoTable.length;
    const fail = new Int32Array(stateCount);

    // 2. Compute failure links by BFS from root.
    const queue: number[] = [];
    const root = nonNull(gotoTable[ROOT_STATE], "gotoTable[ROOT_STATE]");
    for (const [, target] of root) {
      fail[target] = ROOT_STATE;
      queue.push(target);
    }
    // Build-time helpers: BFS fail-link computation. State indices in
    // [0, stateCount) are guaranteed valid because every state was
    // pushed via `gotoTable.push(new Map())`. We assert with `nonNull`
    // here because the build runs once per matcher; runtime hot paths
    // (`match`/`screen`) below skip the assertion in favour of `as
    // number` / `as Map<...>` since they're called at scan rate.
    let head = 0;
    while (head < queue.length) {
      const r = nonNull(queue[head++], `queue[${head - 1}]`);
      const rTransitions = nonNull(gotoTable[r], `gotoTable[${r}]`);
      for (const [ch, target] of rTransitions) {
        queue.push(target);
        let state = fail[r] as number;
        while (state !== ROOT_STATE && !nonNull(gotoTable[state], `gotoTable[${state}]`).has(ch)) {
          // Walk further up the fail chain. Reachable only when the
          // failure state for the parent does not accept `ch` either,
          // which requires patterns with deep prefix overlap (e.g.,
          // ["ab", "babc"]). Covered by a dedicated build test.
          state = fail[state] as number;
        }
        const candidate = nonNull(gotoTable[state], `gotoTable[${state}]`).get(ch);
        const failTarget = candidate !== undefined && candidate !== target ? candidate : ROOT_STATE;
        fail[target] = failTarget;
      }
    }

    // 3. Materialise output: for each accepting state, walk the
    //    fail chain and collect patterns. Done once at build time so
    //    runtime emission is O(matches) rather than O(matches × depth).
    const output: ReadonlyArray<MatchedPattern>[] = new Array(stateCount).fill(NO_OUTPUT);
    for (let s = 0; s < stateCount; s++) {
      const direct = acceptingMatchAt.get(s);
      const collected: MatchedPattern[] = direct !== undefined ? [direct] : [];
      let chain = fail[s] as number;
      while (chain !== ROOT_STATE) {
        const indirect = acceptingMatchAt.get(chain);
        if (indirect !== undefined) {
          collected.push(indirect);
        }
        chain = fail[chain] as number;
      }
      if (collected.length > 0) {
        // Sort longest-first so callers can pick the longest match
        // at a given end position with a single iteration.
        collected.sort((a, b) => b.length - a.length);
        output[s] = Object.freeze(collected);
      }
    }

    return new AhoCorasick(gotoTable, fail, output, patterns.length);
  }

  get patternCount(): number {
    return this.#patternCount;
  }

  /**
   * Walk `text` character-by-character, invoking `callback` for
   * every pattern occurrence. Hits at the same end position are
   * emitted longest-first (so consumers can `break` out of overlap
   * resolution after the first hit).
   */
  match(text: string, callback: MatchCallback): void {
    // Hot path: cast typed-array reads and `gotoTable[state]` to their
    // non-undefined type. Bounds are guaranteed by construction (state
    // ∈ [0, stateCount); `fail` is sized stateCount; `gotoTable` and
    // `output` have stateCount entries). The build path catches any
    // invariant violation via `nonNull`.
    const gotoTable = this.#goto as ReadonlyArray<Map<number, number>>;
    const fail = this.#fail;
    const output = this.#output;
    let state = ROOT_STATE;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      while (state !== ROOT_STATE) {
        const next = (gotoTable[state] as Map<number, number>).get(ch);
        if (next !== undefined) {
          state = next;
          break;
        }
        state = fail[state] as number;
      }
      if (state === ROOT_STATE) {
        const next = (gotoTable[ROOT_STATE] as Map<number, number>).get(ch);
        if (next !== undefined) {
          state = next;
        }
      }
      const outputs = output[state] as ReadonlyArray<MatchedPattern>;
      if (outputs.length === 0) {
        continue;
      }
      for (const out of outputs) {
        callback({
          position: i - out.length + 1,
          patternId: out.patternId,
          length: out.length,
        });
      }
    }
  }

  /**
   * Fast yes/no: does `text` contain *any* pattern? Returns on the
   * first hit. O(n) worst case, typically much less for negative
   * inputs (most text nodes in an Obsidian preview do not contain
   * afm sentinels).
   */
  screen(text: string): boolean {
    const gotoTable = this.#goto as ReadonlyArray<Map<number, number>>;
    const fail = this.#fail;
    const output = this.#output;
    let state = ROOT_STATE;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      while (state !== ROOT_STATE) {
        const next = (gotoTable[state] as Map<number, number>).get(ch);
        if (next !== undefined) {
          state = next;
          break;
        }
        state = fail[state] as number;
      }
      if (state === ROOT_STATE) {
        const next = (gotoTable[ROOT_STATE] as Map<number, number>).get(ch);
        if (next !== undefined) {
          state = next;
        }
      }
      const outputs = output[state] as ReadonlyArray<MatchedPattern>;
      if (outputs.length > 0) {
        return true;
      }
    }
    return false;
  }
}

/**
 * The exact pattern catalogue used by the afm runtime.
 * Pattern ids are stable: callers map them to dispatch handlers
 * (see `src/lezer/inline.ts` and `src/adapters/inline-postprocessor.ts`).
 */
export const AFM_SENTINEL_PATTERNS = Object.freeze([
  "｜", // 0  Ruby explicit start
  "《《", // 1  Bouten open (must precede the bare "《" entry: longest-first)
  "《", // 2  Ruby reading start (also seen as part of bouten)
  "》》", // 3  Bouten close
  "》", // 4  Ruby reading end
  "※［＃", // 5  Gaiji open (superset of annotation open)
  "［＃", // 6  Annotation open
  "］", // 7  Annotation / gaiji close
  "〔", // 8  Gaiji bracket open
  "〕", // 9  Gaiji bracket close
  "〳〵", // 10 Iteration mark (kunoji-ten)
] as const);

export const AFM_PATTERN_ID = Object.freeze({
  rubyExplicit: 0,
  boutenOpen: 1,
  angleOpen: 2,
  boutenClose: 3,
  angleClose: 4,
  gaijiOpen: 5,
  annotationOpen: 6,
  annotationClose: 7,
  gaijiBracketOpen: 8,
  gaijiBracketClose: 9,
  iterationMark: 10,
} as const);

export type AfmPatternId = (typeof AFM_PATTERN_ID)[keyof typeof AFM_PATTERN_ID];

let cachedAfmMatcher: AhoCorasick | undefined;

/** Lazy singleton: built on first call, reused thereafter. */
export function getAfmSentinelMatcher(): AhoCorasick {
  if (cachedAfmMatcher === undefined) {
    cachedAfmMatcher = AhoCorasick.fromPatterns(AFM_SENTINEL_PATTERNS);
  }
  return cachedAfmMatcher;
}
