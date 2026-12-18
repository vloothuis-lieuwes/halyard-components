import type { TreeNode } from "@sourcehaven/halyard";
import { CLASSES, countFor, isAxis, resolveClass, spanOf, weightOf, type LayoutDecor } from "./layout";

/**
 * Where the children of layout markup go (vocabulary 16): a class and
 * number variables for the container, and for each cell. The stylesheet
 * (`.hc-stack`, `.hc-grid`) picks the size class with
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
 * column (the default). Each cell has its grow@1 share in `--hc-weight`.
 * A content-sized block (grow@1 0) is an `hc-fit` cell: `--hc-fit` is the
 * part of the row it may take at most, its share with weight 1, and
 * `--hc-gaps` the gaps in the row (vocabulary 16).
 */
export function placeStack(props: unknown, children: readonly TreeNode[]): Placement {
  if (raw(props, "workshop") === true && (children.length === 2 || children.length === 3)) {
    return { class: "hc-workshop", vars: {}, cells: children.map(() => ({})) };
  }
  const axis = raw(props, "axis");
  const vars: Record<string, number> = {};
  for (const c of CLASSES) vars[`--hc-row-${c}`] = resolveClass(axis, c, isAxis) === "row" ? 1 : 0;
  const weights = children.map((n) => weightOf(decorOf(n), !!n.block));
  const total = weights.reduce((a, w) => a + (w || 1), 0);
  return {
    class: "hc-stack",
    vars,
    cells: weights.map((w): Placement["cells"][number] =>
      w ? { vars: { "--hc-weight": w } } : { class: "hc-fit", vars: { "--hc-fit": 1 / total, "--hc-gaps": children.length - 1 } },
    ),
  };
}

/**
 * grid@1: `--hc-cols-<class>` holds cols per class. Each cell holds its
 * colspan@1 per class in `--hc-span-<class>`, clamped to the columns of that
 * class. The stylesheet drops columns that would be narrower than 160 px
 * and clamps spans to what is left. Every variable is always set, so a
 * nested grid never inherits its parent's values.
 */
export function placeGrid(props: unknown, children: readonly TreeNode[]): Placement {
  const cols = raw(props, "cols");
  const vars: Record<string, number> = {};
  for (const c of CLASSES) vars[`--hc-cols-${c}`] = countFor(cols, c);
  return {
    class: raw(props, "proportional") === true ? "hc-grid hc-proportional" : "hc-grid",
    vars,
    cells: children.map((n) => {
      const cell: Record<string, number> = {};
      for (const c of CLASSES) cell[`--hc-span-${c}`] = Math.min(spanOf(decorOf(n), c), vars[`--hc-cols-${c}`]!);
      return { vars: cell };
    }),
  };
}
