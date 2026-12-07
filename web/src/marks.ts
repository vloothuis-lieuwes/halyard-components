import { markSegments, type Mark } from "@sourcehaven/halyard";
import { html, type TemplateResult } from "lit";
import { t } from "./i18n";

/*
 * Marks on Markdown (vocabulary 12.2). A block's marks count code points of
 * its `text`; on a `text@1` block with marks the server sends `text` equal
 * to `markdown`, so they count the Markdown source. The client puts a
 * marker in the source at the start of every run of marks, then renders as
 * usual, and the text nodes split at the markers. Markers go after a line's
 * block prefix (heading, list, quote, task box, table pipe), never in fenced
 * code, rules or table separators, so the source parses as before.
 */

/** A marker is OPEN, the run's index in decimal digits from DIGIT0, CLOSE. Private use characters. */
const OPEN = "";
const CLOSE = "";
const DIGIT0 = 0xe010;
const MARKER = /([-]{1,6})/g;
/** Characters of the marker alphabet, replaced in a source before markers go in. */
const ALPHABET = /[-]/;

/** The block prefix of a line, which a marker must not split. */
const PREFIX = /^[ \t]*(?:>[ \t]?)*[ \t]*(?:#{1,6}[ \t]+|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|\|[ \t]*)?/;
const FENCE = /^\s*```/;
const SEP_CELL = /^:?-{2,}:?$/;

/** Whether line is a table separator row, such as `| --- | :--: |`. Linear in the line: no backtracking pattern. */
export function isTableSep(line: string): boolean {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").every((c) => SEP_CELL.test(c.trim()));
}

const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

function marker(run: number): string {
  let d = "";
  for (const c of String(run)) d += String.fromCharCode(DIGIT0 + Number(c));
  return OPEN + d + CLOSE;
}

/** The runs of a marked source: each run's marks, by run index. */
export interface MarkedSource {
  source: string;
  runs: Mark[][];
}

/**
 * Puts the markers of marks into source (vocabulary 12.2). Linear in the
 * source plus the marks: one sweep over the runs, one over the lines.
 */
export function markSource(source: string, marks: readonly Mark[]): MarkedSource {
  const cps = Array.from(source, (c) => (ALPHABET.test(c) ? "�" : c));
  const segs = markSegments(cps.join(""), marks);
  const runs = segs.map((s) => s.marks);
  // The run of each code point.
  const runAt = new Int32Array(cps.length);
  let at = 0;
  segs.forEach((s, k) => {
    const n = Array.from(s.text).length;
    runAt.fill(k, at, at + n);
    at += n;
  });
  let out = "";
  let start = 0;
  let fenced = false;
  while (start <= cps.length) {
    let end = start;
    while (end < cps.length && cps[end] !== "\n") end++;
    const line = cps.slice(start, end).join("");
    const fence = FENCE.test(line);
    if (fence) fenced = !fenced;
    if (fence || fenced || line.trim() === "" || RULE.test(line) || isTableSep(line)) {
      out += line;
    } else {
      const p = start + Array.from(PREFIX.exec(line)?.[0] ?? "").length;
      out += cps.slice(start, p).join("");
      for (let i = p; i < end; i++) {
        if (i === p || runAt[i] !== runAt[i - 1]) out += marker(runAt[i]!);
        out += cps[i];
      }
    }
    if (end < cps.length) out += "\n";
    start = end + 1;
  }
  return { source: out, runs };
}

/**
 * Draws the text nodes of a marked source in render order: it splits them
 * at the markers and wraps a run with marks in a `<mark>` that activates
 * them. Link targets and image sources only move the current run.
 */
export class Marking {
  private run = -1;

  constructor(
    private readonly runs: readonly Mark[][],
    private readonly open: (ids: string[]) => void,
  ) {}

  /** s without markers; the current run moves to the last marker in it. */
  strip(s: string): string {
    return s.replace(MARKER, (_, d: string) => {
      this.run = digits(d);
      return "";
    });
  }

  /** s as text with its runs of marks drawn. */
  text(s: string): (TemplateResult | string)[] {
    const out: (TemplateResult | string)[] = [];
    let at = 0;
    for (const m of s.matchAll(MARKER)) {
      if (m.index > at) out.push(this.piece(s.slice(at, m.index)));
      this.run = digits(m[1]!);
      at = m.index + m[0].length;
    }
    if (at < s.length) out.push(this.piece(s.slice(at)));
    return out;
  }

  private piece(s: string): TemplateResult | string {
    const marks = this.runs[this.run] ?? [];
    if (marks.length === 0) return s;
    // The title names the first mark only, so the output stays bounded.
    const title = marks.length > 1 ? `${marks[0]!.label} ${t("moreCount", marks.length - 1)}` : marks[0]!.label;
    const ids = marks.map((m) => m.id);
    const go = (e: Event): void => {
      e.stopPropagation();
      // A click that ends a text selection does not activate the marks.
      if (typeof document !== "undefined" && document.getSelection()?.isCollapsed === false) return;
      this.open(ids);
    };
    return html`<mark class="hy-mark" title=${title} tabindex="0" @click=${go}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") (e.preventDefault(), go(e));
      }}>${s}</mark>`;
  }
}

/** s without markers, and the markers it held, in order (vocabulary 12.2). */
export function unmark(s: string): [string, string] {
  if (!s.includes(OPEN)) return [s, ""];
  let moved = "";
  const clean = s.replace(MARKER, (m) => ((moved += m), ""));
  return [clean, moved];
}

function digits(d: string): number {
  let n = 0;
  for (const c of d) n = n * 10 + (c.charCodeAt(0) - DIGIT0);
  return n;
}

/** The marks of a block to draw on its Markdown: only when `text` is the Markdown source (vocabulary 12.2). */
export function markdownMarks(text: unknown, markdown: string, marks: readonly Mark[]): readonly Mark[] {
  return marks.length > 0 && typeof text === "string" && text === markdown ? marks : [];
}
