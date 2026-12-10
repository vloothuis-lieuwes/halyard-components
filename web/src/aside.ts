import { actionForm, BASELINE_INPUT, isLayout, type Action, type TreeNode } from "@sourcehaven/halyard";
import { isTabbed } from "./tabs";
import { isPageForm, T } from "./vocab";

/**
 * Asides (vocabulary 11.9): markup that supports what is around it. The
 * item lens lifts the leading asides of the open tab, or of the root of a
 * page that is not tabbed, into its side column when wide.
 */

/** At most this many asides are lifted per page (vocabulary 13). */
export const MAX_LIFTED = 8;

export function isAside(n: TreeNode): boolean {
  return n.markup?.kind === T.aside;
}

/** Whether aside n holds only blocks other than inputs, and unlabelled stack@1 and grid@1 markup. */
export function wellFormed(n: TreeNode): boolean {
  const ok = (c: TreeNode): boolean => {
    if (c.block) return c.block.type !== BASELINE_INPUT && c.children.every(ok);
    const m = c.markup;
    return !!m && isLayout(m) && (m.kind === T.stack || m.kind === T.grid) && c.children.every(ok);
  };
  return isAside(n) && n.children.every(ok);
}

/**
 * The leading asides among nodes, the children of the open tab or of an
 * untabbed root: well-formed asides with only asides before them, at most
 * MAX_LIFTED. Page forms before them do not count, as at the root they
 * stand above the body.
 */
export function leadingAsides(nodes: readonly TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  for (const n of nodes) {
    if (isPageForm(n)) continue;
    if (!isAside(n) || !wellFormed(n) || out.length >= MAX_LIFTED) break;
    out.push(n);
  }
  return out;
}

/** Whether the body root, or any of its tabs, has a leading aside: the side column then stays for the whole page. */
export function hasLeadingAsides(root: TreeNode): boolean {
  if (!isTabbed(root)) return leadingAsides(root.children).length > 0;
  return root.children.some((t) => leadingAsides(t.children).length > 0);
}

/**
 * The ids of the form markup drawn with node, the body or its open tab. A
 * form inside a tab bar below it may be closed, so it does not count: the
 * server keeps an aside and its forms in one tab (vocabulary 11.9).
 */
export function drawnForms(node: TreeNode): Set<string> {
  const out = new Set<string>();
  const walk = (nodes: readonly TreeNode[]): void => {
    for (const n of nodes) {
      if (n.markup?.kind === T.tab) continue;
      if (n.markup && isPageForm(n)) out.add(n.markup.id);
      walk(n.children);
    }
  };
  walk(node.children);
  return out;
}

/**
 * Splits the markup actions of an aside: those it offers itself, and form
 * actions the lens draws with their form instead. A form action whose form
 * is not in drawn is not offered (vocabulary 11.9). One whose form is in
 * movable moves to it, for an aside drawn in place.
 */
export function asideActions(actions: readonly Action[], drawn: ReadonlySet<string>, movable: ReadonlySet<string> = new Set()): { own: Action[]; moved: Action[] } {
  const own: Action[] = [];
  const moved: Action[] = [];
  for (const a of actions) {
    const f = actionForm(a);
    if (!f) own.push(a);
    else if (movable.has(f)) moved.push(a);
    else if (drawn.has(f)) own.push(a);
  }
  return { own, moved };
}
