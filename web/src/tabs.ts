import { type TreeNode } from "@sourcehaven/halyard";
import { T } from "./vocab";

/** A run of tree nodes to draw: one node, or the tab bar of all `halyard-components.tab@1` siblings, drawn where the first tab is (vocabulary 11.5). */
export type Segment = { kind: "node"; node: TreeNode } | { kind: "tabs"; tabs: TreeNode[] };

/** Reports whether n is a `halyard-components.tab@1` markup node. */
export function isTab(n: TreeNode): boolean {
  return !!n.markup && n.markup.kind === T.tab;
}

/** Splits sibling nodes into segments, gathering every tab into one bar at the place of the first tab. */
export function segments(nodes: TreeNode[]): Segment[] {
  const tabs = nodes.filter(isTab);
  const out: Segment[] = [];
  let placed = false;
  for (const n of nodes) {
    if (!isTab(n)) out.push({ kind: "node", node: n });
    else if (!placed) {
      out.push({ kind: "tabs", tabs });
      placed = true;
    }
  }
  return out;
}

/** Reports whether a page is tabbed: it has root children and every one is a tab. */
export function isTabbed(root: TreeNode): boolean {
  return root.children.length > 0 && root.children.every(isTab);
}
