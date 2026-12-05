import { html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { listItem, MAX_SOURCE, parseMarkdown, renderBlock, renderInline, type Inline, type MarkdownHost, type MdBlock } from "./markdown";

/**
 * The rendered diff of a `halyard-components.diff@1`, drawn like rela's history page.
 *
 * Both sides are parsed by the client's Markdown parser and split into
 * units: top-level blocks, but every list item and table row is a unit of
 * its own. Units are matched by content; removed and added units are paired
 * by word similarity, and a pair is diffed word by word on its parsed inline
 * nodes, so links, code and formatting never block it. Everything renders
 * through the Markdown renderer, so no HTML is ever interpreted.
 *
 * The work is bounded: each side holds at most MAX_SOURCE characters, every
 * edit table at most MAX_CELLS cells, the whole diff at most TOTAL_CELLS
 * cells and DEADLINE_MS milliseconds. Past a bound, units fall back to a
 * plain removal and addition, or the caller shows the server's hunks.
 */

/** Above this many cells one edit table is skipped. */
export const MAX_CELLS = 2_000_000;
/** The cell budget of one whole diff. */
export const TOTAL_CELLS = 6_000_000;
/** The time budget of one whole diff. */
export const DEADLINE_MS = 250;
/** Above this many candidate pairs, removed and added units pair by position. */
const MAX_ALIGN = 40_000;
const MIN_SIMILARITY = 0.3;

type Op = "equal" | "del" | "add";
interface EditOp {
  op: Op;
  i: number;
  j: number;
}

/** Overrides of the bounds, for tests. */
export interface DiffBounds {
  cells?: number;
  deadlineMs?: number;
  now?: () => number;
}

class Budget {
  cells: number;
  readonly now: () => number;
  readonly end: number;
  constructor(b: DiffBounds = {}) {
    this.cells = b.cells ?? TOTAL_CELLS;
    this.now = b.now ?? (() => performance.now());
    this.end = this.now() + (b.deadlineMs ?? DEADLINE_MS);
  }
  get late(): boolean {
    return this.now() > this.end;
  }
  /** Takes `n` cells, or says the budget cannot pay for them. */
  take(n: number): boolean {
    if (n > MAX_CELLS || n > this.cells || this.late) return false;
    this.cells -= n;
    return true;
  }
}

/**
 * Edit script between two key arrays. The common prefix and suffix are
 * trimmed; a middle too large for the budget becomes one removal followed
 * by one addition, and `exact` is false.
 */
function lcsOps(a: readonly string[], b: readonly string[], budget: Budget): { ops: EditOp[]; exact: boolean } {
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
  let hiA = a.length;
  let hiB = b.length;
  while (hiA > lo && hiB > lo && a[hiA - 1] === b[hiB - 1]) {
    hiA--;
    hiB--;
  }
  const ops: EditOp[] = [];
  for (let k = 0; k < lo; k++) ops.push({ op: "equal", i: k, j: k });
  const n = hiA - lo;
  const m = hiB - lo;
  let exact = true;
  if (n > 0 && m > 0 && !budget.take(n * m)) {
    exact = false;
    for (let i = lo; i < hiA; i++) ops.push({ op: "del", i, j: lo });
    for (let j = lo; j < hiB; j++) ops.push({ op: "add", i: hiA, j });
  } else {
    const w = m + 1;
    const dp = new Int32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        dp[i * w + j] = a[lo + i] === b[lo + j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[lo + i] === b[lo + j]) ops.push({ op: "equal", i: lo + i++, j: lo + j++ });
      else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) ops.push({ op: "del", i: lo + i++, j: lo + j });
      else ops.push({ op: "add", i: lo + i, j: lo + j++ });
    }
    while (i < n) ops.push({ op: "del", i: lo + i++, j: lo + j });
    while (j < m) ops.push({ op: "add", i: lo + i, j: lo + j++ });
  }
  for (let k = 0; k < a.length - hiA; k++) ops.push({ op: "equal", i: hiA + k, j: hiB + k });
  return { ops, exact };
}

const WORD = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
const SPACE = /^\s+$/;

function tokens(s: string): string[] {
  return s.match(WORD) ?? [];
}

// ---------- Inline word diff ----------

/** A formatting wrapper around a leaf: strong, em, del or a link. */
type Wrap = { t: "strong" | "em" | "del" } | { t: "link"; href: string };
type Leaf = Extract<Inline, { t: "text" | "code" | "image" | "br" }>;
interface Atom {
  path: Wrap[];
  pk: string;
  leaf: Leaf;
  key: string;
  space: boolean;
}

function atoms(nodes: readonly Inline[], path: Wrap[] = [], out: Atom[] = []): Atom[] {
  const pk = JSON.stringify(path);
  for (const n of nodes) {
    if (n.t === "text") {
      for (const w of tokens(n.text)) out.push({ path, pk, leaf: { t: "text", text: w }, key: `${pk}\0t${w}`, space: SPACE.test(w) });
    } else if (n.t === "code" || n.t === "image" || n.t === "br") {
      out.push({ path, pk, leaf: n, key: `${pk}\0${JSON.stringify(n)}`, space: false });
    } else {
      const wrap: Wrap = n.t === "link" ? { t: "link", href: n.href } : { t: n.t };
      atoms(n.children, [...path, wrap], out);
    }
  }
  return out;
}

function wrapLeaves(path: readonly Wrap[], leaves: Inline[]): Inline[] {
  let nodes = leaves;
  for (let k = path.length - 1; k >= 0; k--) {
    const w = path[k]!;
    nodes = [w.t === "link" ? { t: "link", href: w.href, children: nodes } : { t: w.t, children: nodes }];
  }
  return nodes;
}

function mark(op: Op, content: TemplateResult | string): TemplateResult | string {
  if (op === "add") return html`<ins class="hy-diff-ins">${content}</ins>`;
  if (op === "del") return html`<del class="hy-diff-del">${content}</del>`;
  return content;
}

/** Ops of an edit script with an equal space between two like changes folded into them, so a run reads as one mark. */
function bridged<T extends { space: boolean }>(ops: EditOp[], x: readonly T[], y: readonly T[]): { op: Op; v: T }[] {
  const out = ops.map((o) => ({ op: o.op, v: o.op === "add" ? y[o.j]! : x[o.i]! }));
  for (let k = 1; k < out.length - 1; k++) {
    const prev = out[k - 1]!;
    const cur = out[k]!;
    if (cur.op === "equal" && cur.v.space && prev.op !== "equal" && out[k + 1]!.op === prev.op) cur.op = prev.op;
  }
  return out;
}

/** Word diff of two inline runs, or null when the budget cannot pay for it. */
function diffInline(app: MarkdownHost, before: readonly Inline[], after: readonly Inline[], budget: Budget): TemplateResult | null {
  const x = atoms(before);
  const y = atoms(after);
  const { ops, exact } = lcsOps(
    x.map((a) => a.key),
    y.map((a) => a.key),
    budget,
  );
  if (!exact) return null;
  const parts: (TemplateResult | string)[] = [];
  let run: Atom[] = [];
  let runOp: Op = "equal";
  const flush = (): void => {
    if (run.length) parts.push(mark(runOp, renderInline(app, wrapLeaves(run[0]!.path, run.map((a) => a.leaf)))));
    run = [];
  };
  for (const { op, v } of bridged(ops, x, y)) {
    if (op !== runOp || (run.length && run[0]!.pk !== v.pk)) flush();
    runOp = op;
    run.push(v);
  }
  flush();
  return html`${parts}`;
}

/** Word diff of two plain texts, or null when the budget cannot pay for it. */
function diffPlain(before: string, after: string, budget: Budget): TemplateResult | null {
  const x = tokens(before).map((t) => ({ t, space: SPACE.test(t) }));
  const y = tokens(after).map((t) => ({ t, space: SPACE.test(t) }));
  const { ops, exact } = lcsOps(
    x.map((a) => a.t),
    y.map((a) => a.t),
    budget,
  );
  if (!exact) return null;
  const parts: (TemplateResult | string)[] = [];
  let run = "";
  let runOp: Op = "equal";
  for (const { op, v } of bridged(ops, x, y)) {
    if (op !== runOp && run) {
      parts.push(mark(runOp, run));
      run = "";
    }
    runOp = op;
    run += v.t;
  }
  if (run) parts.push(mark(runOp, run));
  return html`${parts}`;
}

// ---------- Units ----------

type Kind = "block" | "li" | "head" | "row";
interface Unit {
  kind: Kind;
  key: string;
  words: Set<string>;
  side: "a" | "b";
  /** The index of the top-level list or table the unit belongs to, on its own side. */
  container: number;
  block?: MdBlock;
  inline?: Inline[];
  cells?: Inline[][];
  list?: "ul" | "ol";
  /** For a list item: done, not done, or not a task. */
  task?: boolean | null;
}

function plainOf(nodes: readonly Inline[]): string {
  return nodes.map((n) => ("children" in n ? plainOf(n.children) : n.t === "text" || n.t === "code" ? n.text : n.t === "image" ? n.alt : " ")).join("");
}

function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function unitsOf(blocks: readonly MdBlock[], side: "a" | "b"): Unit[] {
  const out: Unit[] = [];
  blocks.forEach((b, container) => {
    const base = { side, container };
    if (b.t === "ul" || b.t === "ol") {
      b.items.forEach((it, k) => {
        const task = b.tasks?.[k] ?? null;
        out.push({ ...base, kind: "li", list: b.t, inline: it, task, key: `li|${b.t}|${task}|${JSON.stringify(it)}`, words: wordsOf(plainOf(it)) });
      });
    } else if (b.t === "table") {
      out.push({ ...base, kind: "head", cells: b.head, key: `head|${JSON.stringify(b.head)}`, words: wordsOf(b.head.map(plainOf).join(" ")) });
      for (const r of b.rows) out.push({ ...base, kind: "row", cells: r, key: `row|${JSON.stringify(r)}`, words: wordsOf(r.map(plainOf).join(" ")) });
    } else {
      const text = b.t === "pre" ? b.text : "children" in b ? plainOf(b.children) : "";
      out.push({ ...base, kind: "block", block: b, key: `b|${JSON.stringify(b)}`, words: wordsOf(text) });
    }
  });
  return out;
}

function similarity(x: Set<string>, y: Set<string>): number {
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  const union = x.size + y.size - shared;
  return union === 0 ? 1 : shared / union;
}

function pairable(d: Unit, a: Unit): boolean {
  if (d.kind !== a.kind || d.list !== a.list) return false;
  if (d.cells && a.cells) return d.cells.length === a.cells.length;
  const x = d.block;
  const y = a.block;
  if (!x || !y) return d.kind === "li";
  if (x.t !== y.t || x.t === "hr") return false;
  return x.t !== "h" || x.level === (y as Extract<MdBlock, { t: "h" }>).level;
}

/** Order-preserving pairing of removed and added units that maximises total similarity. */
function align(dels: Unit[], adds: Unit[]): [number, number][] {
  const n = dels.length;
  const m = adds.length;
  const score = (i: number, j: number): number => {
    if (!pairable(dels[i]!, adds[j]!)) return 0;
    const s = similarity(dels[i]!.words, adds[j]!.words);
    return s >= MIN_SIMILARITY ? s : 0;
  };
  const pairs: [number, number][] = [];
  if (n * m > MAX_ALIGN) {
    for (let p = 0; p < Math.min(n, m); p++) if (score(p, p) > 0) pairs.push([p, p]);
    return pairs;
  }
  const s = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => score(i, j)));
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!, s[i]![j]! > 0 ? s[i]![j]! + dp[i + 1]![j + 1]! : 0);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (s[i]![j]! > 0 && dp[i]![j] === s[i]![j]! + dp[i + 1]![j + 1]!) pairs.push([i++, j++]);
    else if (dp[i]![j] === dp[i + 1]![j]) i++;
    else j++;
  }
  return pairs;
}

// ---------- Rows and rendering ----------

type RowOp = "equal" | "add" | "del" | "change";
interface Row {
  op: RowOp;
  unit: Unit;
  /** For a change: the diffed inline content, or one per cell. */
  content?: TemplateResult;
  cells?: TemplateResult[];
}

function pairRow(app: MarkdownHost, d: Unit, a: Unit, budget: Budget): Row | null {
  if (d.cells && a.cells) {
    const cells: TemplateResult[] = [];
    for (let c = 0; c < a.cells.length; c++) {
      const t = diffInline(app, d.cells[c]!, a.cells[c]!, budget);
      if (!t) return null;
      cells.push(t);
    }
    return { op: "change", unit: a, cells };
  }
  if (d.inline && a.inline) {
    const t = diffInline(app, d.inline, a.inline, budget);
    return t ? { op: "change", unit: a, content: t } : null;
  }
  const x = d.block!;
  const y = a.block!;
  const t =
    x.t === "pre" && y.t === "pre"
      ? diffPlain(x.text, y.text, budget)
      : "children" in x && "children" in y
        ? diffInline(app, x.children, y.children, budget)
        : null;
  return t ? { op: "change", unit: a, content: t } : null;
}

function diffRows(app: MarkdownHost, before: MdBlock[], after: MdBlock[], budget: Budget): Row[] {
  const a = unitsOf(before, "a");
  const b = unitsOf(after, "b");
  const { ops } = lcsOps(
    a.map((u) => u.key),
    b.map((u) => u.key),
    budget,
  );
  const rows: Row[] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k]!.op === "equal") {
      rows.push({ op: "equal", unit: b[ops[k++]!.j]! });
      continue;
    }
    const dels: Unit[] = [];
    const adds: Unit[] = [];
    for (; k < ops.length && ops[k]!.op !== "equal"; k++) {
      if (ops[k]!.op === "del") dels.push(a[ops[k]!.i]!);
      else adds.push(b[ops[k]!.j]!);
    }
    let di = 0;
    let ai = 0;
    const flush = (dEnd: number, aEnd: number): void => {
      while (di < dEnd) rows.push({ op: "del", unit: dels[di++]! });
      while (ai < aEnd) rows.push({ op: "add", unit: adds[ai++]! });
    };
    for (const [p, q] of align(dels, adds)) {
      flush(p, q);
      const row = pairRow(app, dels[p]!, adds[q]!, budget);
      if (row) {
        rows.push(row);
        di++;
        ai++;
      } else flush(p + 1, q + 1);
    }
    flush(dels.length, adds.length);
  }
  return rows;
}

function changedBlock(b: MdBlock, content: TemplateResult): TemplateResult {
  switch (b.t) {
    case "pre":
      return html`<pre><code>${content}</code></pre>`;
    case "quote":
      return html`<blockquote>${content}</blockquote>`;
    case "h":
      return headingOf(b.level, content);
    default:
      return html`<p>${content}</p>`;
  }
}

/** A heading shifted by two, like the Markdown renderer's. */
function headingOf(level: number, content: TemplateResult): TemplateResult {
  switch (Math.min(6, level + 2)) {
    case 3:
      return html`<h3>${content}</h3>`;
    case 4:
      return html`<h4>${content}</h4>`;
    case 5:
      return html`<h5>${content}</h5>`;
    default:
      return html`<h6>${content}</h6>`;
  }
}

function blockOf(app: MarkdownHost, r: Row): TemplateResult {
  const b = r.unit.block!;
  if (r.op === "change") return html`<div class="hy-diff-unit" data-op="change">${changedBlock(b, r.content!)}</div>`;
  if (r.op === "equal") return renderBlock(app, b);
  return html`<div class="hy-diff-unit" data-op=${r.op}>${mark(r.op, renderBlock(app, b))}</div>`;
}

function itemOf(app: MarkdownHost, r: Row): TemplateResult {
  const u = r.unit;
  if (r.op === "change") return listItem(app, u.inline!, u.task, "change", r.content);
  if (r.op === "equal") return listItem(app, u.inline!, u.task);
  return listItem(app, u.inline!, u.task, r.op, html`${mark(r.op, renderInline(app, u.inline!))}`);
}

function cellsOf(app: MarkdownHost, r: Row, tag: "th" | "td"): TemplateResult[] {
  const cells = r.op === "change" ? r.cells! : r.unit.cells!.map((c) => mark(r.op as Op, renderInline(app, c)));
  return cells.map((c) => (tag === "th" ? html`<th>${c}</th>` : html`<td>${c}</td>`));
}

/** Takes the run of rows from `start` that render as one list or one table. */
function takeRun(rows: Row[], start: number): Row[] {
  const first = rows[start]!.unit;
  const table = first.kind === "head" || first.kind === "row";
  const seen: Partial<Record<"a" | "b", number>> = {};
  const run: Row[] = [];
  for (let k = start; k < rows.length; k++) {
    const r = rows[k]!;
    const u = r.unit;
    if (table ? u.kind !== "head" && u.kind !== "row" : u.kind !== "li" || u.list !== first.list) break;
    const sides: ("a" | "b")[] = r.op === "del" ? ["a"] : r.op === "add" ? ["b"] : [u.side];
    if (sides.some((s) => seen[s] !== undefined && seen[s] !== u.container)) break;
    if (table && u.kind === "head" && run.some((x) => x.unit.kind === "row" && x.unit.side === u.side)) break;
    for (const s of sides) seen[s] = u.container;
    run.push(r);
  }
  return run;
}

function rowAttr(r: Row): string | undefined {
  return r.op === "equal" ? undefined : r.op;
}

function renderRows(app: MarkdownHost, rows: Row[]): TemplateResult[] {
  const out: TemplateResult[] = [];
  let k = 0;
  while (k < rows.length) {
    const r = rows[k]!;
    if (r.unit.kind === "block") {
      out.push(blockOf(app, r));
      k++;
      continue;
    }
    const run = takeRun(rows, k);
    k += run.length;
    if (r.unit.kind === "li") {
      const items = run.map((x) => itemOf(app, x));
      out.push(r.unit.list === "ol" ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`);
      continue;
    }
    const heads = run.filter((x) => x.unit.kind === "head");
    const head = heads.find((x) => x.op !== "del") ?? heads[0];
    out.push(html`<table>
      ${head ? html`<thead><tr data-op=${ifDefined(rowAttr(head))}>${cellsOf(app, head, "th")}</tr></thead>` : ""}
      <tbody>${run.filter((x) => x.unit.kind === "row").map((x) => html`<tr data-op=${ifDefined(rowAttr(x))}>${cellsOf(app, x, "td")}</tr>`)}</tbody>
    </table>`);
  }
  return out;
}

/** The before and after texts of a list of hunks. */
export function sides(hunks: readonly { op: string; text: string }[]): { before: string; after: string } {
  let before = "";
  let after = "";
  for (const h of hunks) {
    if (h.op !== "insert") before += h.text;
    if (h.op !== "delete") after += h.text;
  }
  return { before, after };
}

/**
 * The rendered diff of two texts, or null when a side is larger than
 * MAX_SOURCE or the work exceeds its budget; the caller then shows the hunks.
 */
export function renderedDiff(app: MarkdownHost, before: string, after: string, format: "text" | "markdown", bounds?: DiffBounds): TemplateResult | null {
  if (before.length > MAX_SOURCE || after.length > MAX_SOURCE) return null;
  const budget = new Budget(bounds);
  if (format === "text") return diffPlain(before, after, budget);
  const rows = diffRows(app, parseMarkdown(before), parseMarkdown(after), budget);
  if (budget.late) return null;
  return html`<div class="hy-markdown hy-diff-md">${renderRows(app, rows)}</div>`;
}
