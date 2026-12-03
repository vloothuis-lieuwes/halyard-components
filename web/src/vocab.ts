import {
  clone,
  tree,
  InvalidPage,
  type Action,
  type Block,
  type Markup,
  type OptimisticKinds,
  type Page,
  type Props,
  type Submit,
  type TreeNode,
} from "@sourcehaven/halyard";

/** Vocabulary name as it appears in `Page.uses`. */
export const NAME = "halyard-components";
/** Vocabulary version this package implements. */
export const VERSION = "1.0";

/** Lenses (vocabulary section 1). */
export const LENSES = ["list", "board", "timeline", "item", "table"] as const;
/** A lens this vocabulary defines. */
export type Lens = (typeof LENSES)[number];

/** Block types (section 2). */
export const BlockType = { card: "card", bar: "bar", row: "row", header: "header", text: "text" } as const;
/** Markup kinds (section 4). */
export const Kind = { lane: "lane", group: "group", section: "section", part: "part", highlight: "highlight" } as const;
/** Link kinds (section 5). */
export const LinkKind = { depends: "depends", relates: "relates" } as const;

/** Tones (section 2). */
export const TONES = ["neutral", "attention", "active", "waiting", "done"] as const;
/** A tone. Unknown tones read as `neutral`. */
export type Tone = (typeof TONES)[number];

/** Drag modes of the `drag` facet (section 3). */
export type DragMode = "move" | "start" | "end";

/** Lens shape check results (section 7). */
export const CHECK_OK = "ok";
/** A lens shape problem code. */
export type ShapeCode = "board_shape" | "timeline_shape" | "item_shape" | "table_shape";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Returns `props.tone`, or `neutral` when absent or unknown. */
export function tone(p: Props | undefined): Tone {
  const t = p?.["tone"];
  return (TONES as readonly unknown[]).includes(t) ? (t as Tone) : "neutral";
}

/** Returns `props.badges`, skipping entries that are not strings. */
export function badges(p: Props | undefined): string[] {
  const v = p?.["badges"];
  return Array.isArray(v) ? v.filter((b): b is string => typeof b === "string") : [];
}

/** Returns `props.key`, or "". */
export function key(p: Props | undefined): string {
  return str(p?.["key"]);
}

/** Returns `props.markdown`, or "". */
export function markdown(p: Props | undefined): string {
  return str(p?.["markdown"]);
}

/** Returns `props.count` when it is a non-negative whole number, else null. */
export function count(p: Props | undefined): number | null {
  const v = p?.["count"];
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}

/** A time span (section 3). `end` is inclusive for dates. */
export interface Span {
  start: string;
  end: string;
  progress?: number;
  /** Both ends are plain dates (`YYYY-MM-DD`). */
  dateOnly: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Parses an ISO 8601 date or date-time to epoch milliseconds (dates at UTC midnight), or null. */
export function parseTime(s: string): number | null {
  if (DATE.test(s)) {
    const t = Date.parse(s + "T00:00:00Z");
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? null : t;
  }
  if (!DATETIME.test(s)) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

/** Reads a span from a facet or prop value, or null when it is malformed. */
export function parseSpan(v: unknown): Span | null {
  if (!isObject(v)) return null;
  const start = str(v["start"]);
  const end = str(v["end"]);
  const a = parseTime(start);
  const b = parseTime(end);
  if (a === null || b === null || b < a) return null;
  const s: Span = { start, end, dateOnly: DATE.test(start) && DATE.test(end) };
  const p = v["progress"];
  if (p !== undefined) {
    if (typeof p !== "number" || p < 0 || p > 1) return null;
    s.progress = p;
  }
  return s;
}

/** Returns the block's `span` facet. */
export function blockSpan(b: Block): Span | null {
  return parseSpan(b.facets?.["span"]);
}

/** Returns a markup entry's span, such as a timeline group's summary. Markup has no facets in the core, so it sits in `props.span`. */
export function markupSpan(m: Markup): Span | null {
  return parseSpan(m.props?.["span"]);
}

/** The optimistic kind this vocabulary adds for drag actions (section 3, `drag` facet). */
export const OPTIMISTIC_SPAN = "span";

/** Returns the page with the subject's `span` facet set from `values.start` and `values.end`, or null when the change does not apply (section 3). */
export function optimisticSpan(page: Page, s: Submit): Page | null {
  const i = page.blocks.findIndex((b) => b.id === s.subject);
  const old = i < 0 ? undefined : page.blocks[i]!.facets?.["span"];
  if (!isObject(old)) return null;
  const span: Record<string, unknown> = { ...old };
  let changed = false;
  for (const k of ["start", "end"] as const) {
    const v = s.values?.[k];
    if (typeof v === "string") {
      span[k] = v;
      changed = true;
    }
  }
  if (!changed || !parseSpan(span)) return null;
  const out = clone(page);
  out.blocks[i]!.facets = { ...out.blocks[i]!.facets, span };
  return out;
}

/** The optimistic kinds of this vocabulary, for `PageSession`. */
export const OPTIMISTIC_KINDS: OptimisticKinds = { [OPTIMISTIC_SPAN]: optimisticSpan };

/** Returns `props.progress` of markup when it lies in 0..1, else null. */
export function progress(p: Props | undefined): number | null {
  const v = p?.["progress"];
  return typeof v === "number" && v >= 0 && v <= 1 ? v : null;
}

/** The `category` facet of a card. */
export interface Category {
  axis: string;
  value: string;
}

/** Returns the block's `category` facet, or null. */
export function category(b: Block): Category | null {
  const v = b.facets?.["category"];
  if (!isObject(v) || !str(v["axis"])) return null;
  return { axis: str(v["axis"]), value: str(v["value"]) };
}

/** One table column. */
export interface Column {
  field: string;
  label: string;
  align?: "start" | "end" | "center" | (string & {});
}

/** Returns `Page.facets.columns`, or null when absent, empty or holding a column without a field. */
export function columns(page: Page): Column[] | null {
  const v = page.facets?.["columns"];
  if (!Array.isArray(v) || v.length === 0) return null;
  const out: Column[] = [];
  for (const c of v) {
    if (!isObject(c) || !str(c["field"])) return null;
    const col: Column = { field: str(c["field"]), label: str(c["label"]) };
    if (str(c["align"])) col.align = str(c["align"]);
    out.push(col);
  }
  return out;
}

/** The `drag` facet of a drag gesture action. */
export interface DragFacet {
  axis: string;
  mode: DragMode;
}

/** Returns the action's `drag` facet with `mode` defaulting to `move`, or null when absent or unknown. */
export function dragFacet(a: Action): DragFacet | null {
  const v = a.facets?.["drag"];
  if (!isObject(v)) return null;
  const mode = str(v["mode"]) || "move";
  if (mode !== "move" && mode !== "start" && mode !== "end") return null;
  return { axis: str(v["axis"]), mode };
}

/** Reports whether lens is one this vocabulary defines. */
export function knownLens(lens: string | undefined): lens is Lens {
  return (LENSES as readonly unknown[]).includes(lens);
}

/** Reports whether the page declares a major version of this vocabulary that this package understands. */
export function usesVocabulary(page: Page): boolean {
  const major = (v: string): string => v.split(".")[0] ?? "";
  return (page.uses ?? []).some((u) => u.name === NAME && major(u.version) === major(VERSION));
}

const isKind = (n: TreeNode, kind: string): boolean => n.markup?.kind === kind;
const laneOK = (n: TreeNode): boolean => n.children.every((c) => !c.markup);

function checkBoard(root: TreeNode): ShapeCode | null {
  for (const c of root.children) {
    if (isKind(c, Kind.lane)) {
      if (!laneOK(c)) return "board_shape";
    } else if (isKind(c, Kind.group)) {
      if (!c.children.every((l) => isKind(l, Kind.lane) && laneOK(l))) return "board_shape";
    } else {
      return "board_shape";
    }
  }
  return null;
}

function checkTimeline(page: Page): ShapeCode | null {
  return page.blocks.every((b) => b.type === BlockType.bar && blockSpan(b)) ? null : "timeline_shape";
}

function checkItem(page: Page): ShapeCode | null {
  return page.subject && page.blocks[0]?.type === BlockType.header ? null : "item_shape";
}

function checkTable(page: Page): ShapeCode | null {
  return columns(page) && page.blocks.every((b) => b.type === BlockType.row) ? null : "table_shape";
}

/**
 * Checks that the page has the shape its lens needs (section 7). Returns
 * `"ok"` or the first problem code. The list lens and lenses this vocabulary
 * does not define pass. An invalid page returns the core validation code.
 */
export function checkLens(page: Page): string {
  let root: TreeNode;
  try {
    root = tree(page);
  } catch (e) {
    if (e instanceof InvalidPage) return e.code;
    throw e;
  }
  const problems: Record<string, () => ShapeCode | null> = {
    board: () => checkBoard(root),
    timeline: () => checkTimeline(page),
    item: () => checkItem(page),
    table: () => checkTable(page),
  };
  return problems[page.lens ?? ""]?.() ?? CHECK_OK;
}

/** The lens a client draws and, when it fell back to `list`, the shape problem. */
export interface EffectiveLens {
  lens: Lens;
  problem: string;
}

/** Returns the lens to draw: the page's lens when it uses this vocabulary, is known and passes {@link checkLens}; else `list`. */
export function effectiveLens(page: Page): EffectiveLens {
  if (!page.lens || !knownLens(page.lens) || !usesVocabulary(page)) return { lens: "list", problem: "" };
  const code = checkLens(page);
  return code === CHECK_OK ? { lens: page.lens, problem: "" } : { lens: "list", problem: code };
}
