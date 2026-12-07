/**
 * Size classes and slots for the layout kinds (vocabulary 16). Pure
 * functions: they read raw props, so a plain value works as well as the
 * per-class object the manifest declares.
 */

/** Size classes, smallest first. */
export const CLASSES = ["slim", "compact", "medium", "expanded", "wide"] as const;
/** A size class. */
export type SizeClass = (typeof CLASSES)[number];

const PX = [360, 600, 840, 1200];
const COLUMNS = [45, 75, 105, 150];

/** The class of an area width in CSS px or dp, or in terminal columns. */
export function classOf(width: number, unit: "px" | "columns" = "px"): SizeClass {
  const cuts = unit === "px" ? PX : COLUMNS;
  let i = 0;
  while (i < cuts.length && width >= cuts[i]!) i++;
  return CLASSES[i]!;
}

/**
 * The value for class cls from a raw prop: a plain value for every class,
 * or an object per class. Mobile first: the largest class sent at or below
 * cls, else the smallest sent. Unknown names and values that fail valid
 * are ignored. Returns undefined when nothing applies.
 */
export function resolveClass<T>(raw: unknown, cls: SizeClass, valid: (v: unknown) => v is T): T | undefined {
  if (valid(raw)) return raw;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const sent = CLASSES.map((c) => (Object.hasOwn(raw, c) ? (raw as Record<string, unknown>)[c] : undefined)).map((v) => (valid(v) ? v : undefined));
  const at = CLASSES.indexOf(cls);
  for (let i = at; i >= 0; i--) if (sent[i] !== undefined) return sent[i];
  return sent.find((v) => v !== undefined);
}

/** Whether v is a layout count or weight: an integer from 1 to 12. */
export function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12;
}

/** Whether v is a direction. */
export function isAxis(v: unknown): v is "row" | "column" {
  return v === "row" || v === "column";
}

/** A count from a raw prop for class cls; 1 when nothing applies. */
export function countFor(raw: unknown, cls: SizeClass): number {
  return resolveClass(raw, cls, isCount) ?? 1;
}

/** The narrowest a grid cell may be, in px or terminal columns. */
export const MIN_CELL = { px: 160, columns: 20 } as const;

/** The columns a grid of width draws: cols for its class, dropped to what fits. */
export function gridColumns(raw: unknown, width: number, unit: "px" | "columns" = "px"): number {
  const want = countFor(raw, classOf(width, unit));
  return Math.max(1, Math.min(want, Math.floor(width / MIN_CELL[unit])));
}

/** Whether a split of this width draws its parts side by side. */
export function splitSideBySide(width: number, unit: "px" | "columns" = "px"): boolean {
  const c = classOf(width, unit);
  return c === "expanded" || c === "wide";
}

/**
 * Slot widths along a row: width shared by the weights. Uses only the
 * parent's width and the weights, never the children's content.
 */
export function slots(width: number, weights: number[]): number[] {
  const w = weights.map((x) => (isCount(x) ? x : 1));
  const total = w.reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  const out = w.map((x) => Math.floor((width * x) / total));
  const rest = width - out.reduce((a, b) => a + b, 0);
  if (out.length) out[out.length - 1]! += rest;
  return out;
}

/** A decoration as the page sends it. */
export interface LayoutDecor {
  readonly name: string;
  readonly props?: unknown;
}

const WEIGHT = "halyard-components.weight@1";
const SPAN = "halyard-components.span@1";

function decorProp(decor: readonly LayoutDecor[] | undefined, name: string, prop: string): unknown {
  const p = decor?.find((x) => x.name === name)?.props;
  if (p === null || typeof p !== "object" || Array.isArray(p) || !Object.hasOwn(p, prop)) return undefined;
  return (p as Record<string, unknown>)[prop];
}

/** The weight@1 share of a child: 1 to 12, else 1. */
export function weightOf(decor: readonly LayoutDecor[] | undefined): number {
  const g = decorProp(decor, WEIGHT, "grow");
  return isCount(g) ? g : 1;
}

/** The span@1 columns of a grid child for class cls, before clamping to the grid. */
export function spanOf(decor: readonly LayoutDecor[] | undefined, cls: SizeClass): number {
  return countFor(decorProp(decor, SPAN, "cols"), cls);
}
