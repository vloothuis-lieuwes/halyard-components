import type { TreeNode } from "@sourcehaven/halyard";
import { CLASSES, countFor, isAxis, resolveClass, spanOf, weightOf, type LayoutDecor } from "./layout";

/**
 * Where the children of layout markup go (vocabulary 16): a class and
 * number variables for the container, and for each cell. The stylesheet
 * (`.hc-stack`, `.hc-grid`, `.hc-split`) picks the size class with
 * container queries on the container, so the class comes from the width
 * the markup is drawn in. The core library draws every child once, in
 * block order; this only says where each goes.
 */
export interface Placement {
  class: string;
  vars: Record<string, number>;
  cells: { class?: string; vars?: Record<string, number> }[];
}

function raw(props: unknown, key: string): unknown {
  if (props === null || typeof props !== "object" || Array.isArray(props) || !Object.hasOwn(props, key)) return undefined;
  return (props as Record<string, unknown>)[key];
}

function decorOf(n: TreeNode): readonly LayoutDecor[] | undefined {
  return n.block?.decor ?? n.markup?.decor;
}

/**
 * stack@1: `--hc-row-<class>` is 1 where the axis is row, 0 where it is
 * column (the default). Each cell has its weight@1 share in `--hc-weight`.
 */
export function placeStack(props: unknown, children: readonly TreeNode[]): Placement {
  const axis = raw(props, "axis");
  const vars: Record<string, number> = {};
  for (const c of CLASSES) vars[`--hc-row-${c}`] = resolveClass(axis, c, isAxis) === "row" ? 1 : 0;
  return { class: "hc-stack", vars, cells: children.map((n) => ({ vars: { "--hc-weight": weightOf(decorOf(n)) } })) };
}

/**
 * grid@1: `--hc-cols-<class>` holds cols per class. Each cell holds its
 * span@1 per class in `--hc-span-<class>`, clamped to the columns of that
 * class. The stylesheet drops columns that would be narrower than 160 px
 * and clamps spans to what is left. Every variable is always set, so a
 * nested grid never inherits its parent's values.
 */
export function placeGrid(props: unknown, children: readonly TreeNode[]): Placement {
  const cols = raw(props, "cols");
  const vars: Record<string, number> = {};
  for (const c of CLASSES) vars[`--hc-cols-${c}`] = countFor(cols, c);
  return {
    class: "hc-grid",
    vars,
    cells: children.map((n) => {
      const cell: Record<string, number> = {};
      for (const c of CLASSES) cell[`--hc-span-${c}`] = Math.min(spanOf(decorOf(n), c), vars[`--hc-cols-${c}`]!);
      return { vars: cell };
    }),
  };
}

/**
 * split@1: the first child is the main area (`hc-main`), the others the
 * aside (`hc-aside`). From `expanded` up the stylesheet puts them in two
 * columns. `--hc-main` is the weight@1 of the main area; `--hc-aside` the
 * largest weight in the aside, since the aside is one column; it is 0
 * when there is no aside. `--hc-rows` is the rows the aside takes, which
 * the main area spans.
 */
export function placeSplit(_props: unknown, children: readonly TreeNode[]): Placement {
  const weights = children.map((n) => weightOf(decorOf(n)));
  const aside = weights.slice(1);
  return {
    class: "hc-split",
    vars: { "--hc-main": weights[0] ?? 1, "--hc-aside": aside.reduce((a, b) => Math.max(a, b), 0), "--hc-rows": Math.max(1, aside.length) },
    cells: children.map((_, i) => ({ class: i === 0 ? "hc-main" : "hc-aside" })),
  };
}
