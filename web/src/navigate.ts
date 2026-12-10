import type { Page, TreeNode } from "@sourcehaven/halyard";
import { decodeDiffV1, decodeItemV1, T, type DiffV1 } from "./vocab";

type Hunk = DiffV1["hunks"][number];

/**
 * The counting of the reading aids of an item page (vocabulary 11.8): the
 * contents, a list of the labelled sections and parts, and the changes in
 * its diff@1 blocks. Pure functions over the drawn tree; item.ts draws them.
 */

/** Caps of the aids per page (vocabulary 13). */
export const MAX_ENTRIES = 200;
export const MAX_CHANGES = 2000;
/** The hunk limit of one diff@1 (vocabulary 13). */
export const MAX_HUNKS = 2000;
/** The least time between two recounts, in ms. */
export const RECOUNT_MS = 250;
const SNIPPET = 60;

/** What the page's `navigate` prop offers. */
export interface NavOffer {
  contents: boolean;
  changes: boolean;
}

/** Reads `navigate` of an item@1 page. Other lenses and unknown values offer nothing. */
export function navigateOf(page: Pick<Page, "lens" | "props">): NavOffer {
  const offer = { contents: false, changes: false };
  if (page.lens !== T.item) return offer;
  for (const v of decodeItemV1(page.props ?? {}).value.navigate) {
    if (v === "contents") offer.contents = true;
    if (v === "changes") offer.changes = true;
  }
  return offer;
}

/** One entry of the contents: a labelled section@1 or group@1. */
export interface NavEntry {
  id: string;
  label: string;
  /** 0 for a first-level entry, 1 for one below it. */
  level: 0 | 1;
  /** Set when the entry's markup holds a diff@1 with an insert or delete hunk. */
  changed: boolean;
}

/** One change: a run of insert and delete hunks with no equal hunk between them, in one diff@1. */
export interface NavChange {
  block: string;
  /** The index of the change among the changes of its block. */
  index: number;
  first: number;
  last: number;
  /** The change's text: each hunk's op and text. */
  key: string;
  /** The position among the changes of the block with the same key. */
  nth: number;
  /** The id and label of the deepest labelled section or part that holds the change, or "". */
  entry: string;
  section: string;
  /** The start of the change's text, on one line. */
  text: string;
  /** The inserted and deleted text, for finding the change in a rendered diff. */
  ins: string;
  del: string;
}

/** What both aids show for the drawn body. */
export interface NavModel {
  entries: NavEntry[];
  changes: NavChange[];
  entriesCut: boolean;
  changesCut: boolean;
  /** Set when a diff@1 was cut at its hunk limit. */
  incomplete: boolean;
}

/** The open tab of tabs, a run of sibling tab nodes. */
export type OpenTab = (tabs: TreeNode[]) => TreeNode | null;

/**
 * What a node needs of the markup around it: the entries of the first and
 * second level that hold it, or -1, and the id and label of the deepest
 * labelled section or part. Copied per node, so each node costs the same
 * whatever its depth.
 */
interface Scope {
  entries: [number, number];
  id: string;
  label: string;
  /** Set inside aside@1 markup, which adds no entries. */
  aside: boolean;
}

/**
 * Counts the entries and changes under root, the drawn body of an item
 * page. Of a run of sibling tabs only the open tab counts. Linear in the
 * nodes and hunks.
 */
export function buildNav(root: TreeNode, open: OpenTab): NavModel {
  const m: NavModel = { entries: [], changes: [], entriesCut: false, changesCut: false, incomplete: false };
  const walk = (nodes: TreeNode[], level: number, sc: Scope): void => {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.block) {
        if (n.block.type === T.diff) diff(m, n.block.id, decodeDiffV1(n.block.props).value.hunks, sc);
        continue;
      }
      const mk = n.markup;
      if (mk?.kind === T.tab) {
        let j = i;
        while (j + 1 < nodes.length && nodes[j + 1]!.markup?.kind === T.tab) j++;
        const t = open(nodes.slice(i, j + 1));
        if (t) walk(t.children, level, sc);
        i = j;
        continue;
      }
      // An aside and all it holds add no entry; its changes count (vocabulary 11.9).
      if (mk?.kind === T.aside) {
        walk(n.children, level, { ...sc, aside: true });
        continue;
      }
      const label = mk?.label?.trim() ?? "";
      if (mk && !sc.aside && (mk.kind === T.section || mk.kind === T.group) && label) {
        const inner: Scope = { entries: [...sc.entries], id: mk.id, label, aside: false };
        if (level < 2) {
          if (m.entries.length < MAX_ENTRIES) {
            inner.entries[level as 0 | 1] = m.entries.length;
            m.entries.push({ id: mk.id, label, level: level as 0 | 1, changed: false });
          } else m.entriesCut = true;
        }
        walk(n.children, level < 2 ? level + 1 : level, inner);
        continue;
      }
      // Forms, groups and layout markup add no entry.
      walk(n.children, level, sc);
    }
  };
  walk(root.children, 0, { entries: [-1, -1], id: "", label: "", aside: false });
  return m;
}

function diff(m: NavModel, block: string, all: readonly Hunk[], sc: Scope): void {
  const hunks = all.slice(0, MAX_HUNKS);
  if (all.length > MAX_HUNKS) m.incomplete = true;
  const runs = changeRuns(hunks);
  const nth = new Map<string, number>();
  for (const [index, [first, last]] of runs.entries()) {
    if (m.changes.length >= MAX_CHANGES) {
      m.changesCut = true;
      break;
    }
    let key = "";
    let ins = "";
    let del = "";
    for (const h of hunks.slice(first, last + 1)) {
      key += `${h.op}\0${h.text}\0`;
      if (h.op === "insert") ins += h.text;
      else del += h.text;
    }
    const k = nth.get(key) ?? 0;
    nth.set(key, k + 1);
    m.changes.push({ block, index, first, last, key, nth: k, entry: sc.id, section: sc.label, text: snippet(ins.trim() ? ins : del), ins, del });
  }
  if (runs.length) for (const e of sc.entries) if (e >= 0) m.entries[e]!.changed = true;
}

/** The first and last hunk of each run of insert and delete hunks with no equal hunk between them. An empty hunk does not end a run. */
export function changeRuns(hunks: readonly Hunk[]): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  let last = -1;
  hunks.forEach((h, i) => {
    if (h.op === "insert" || h.op === "delete") {
      if (start < 0) start = i;
      last = i;
    } else if (h.text !== "" && start >= 0) {
      out.push([start, last]);
      start = -1;
    }
  });
  if (start >= 0) out.push([start, last]);
  return out;
}

function snippet(s: string): string {
  const one = s.split(/\s+/u).filter(Boolean).join(" ");
  const r = [...one];
  return r.length > SNIPPET ? `${r.slice(0, SNIPPET - 1).join("")}…` : one;
}

/**
 * The index of the change that stays current after a recount: the change
 * in the same block with the same text at the same position among the
 * changes with that text, or -1.
 */
export function keepChange(cur: Pick<NavChange, "block" | "key" | "nth">, changes: readonly NavChange[]): number {
  return changes.findIndex((c) => c.block === cur.block && c.key === cur.key && c.nth === cur.nth);
}

/** The nodes from a child of root down to the node with block or markup id, or null when it is not under root. */
export function pathTo(root: TreeNode, id: string): TreeNode[] | null {
  for (const c of root.children) {
    if (c.block?.id === id || c.markup?.id === id) return [c];
    if (c.markup) {
      const p = pathTo(c, id);
      if (p) return [c, ...p];
    }
  }
  return null;
}

/** Where the headings of the contents entries are, in px from the same origin. */
export interface EntryView {
  /** The entry ids in page order, each with the top of its drawn heading, or null when it is not drawn. */
  heads: readonly { id: string; top: number | null }[];
  /** The visible part of the scroll area, below anything stuck over it. */
  top: number;
  bottom: number;
  /** How far the area can still scroll down, or null when it cannot scroll. */
  left: number | null;
  /** The entry the user chose, or "". */
  chosen: string;
}

/** How far a heading may sit above the view and still count as in it, in px. */
const SLACK = 4;

/**
 * The current entry of the contents (vocabulary 11.8), or "" with no
 * drawn heading. The chosen entry while its heading is in view; otherwise
 * the last entry whose heading is above a line, and the first entry when
 * none is. The line is a third of the way down the view and moves to its
 * bottom over the last screenful of scrolling, so each heading can become
 * current and the last one is current at the end.
 */
export function currentEntry(v: EntryView): string {
  const drawn = v.heads.filter((h): h is { id: string; top: number } => h.top !== null);
  if (drawn.length === 0) return "";
  const height = Math.max(0, v.bottom - v.top);
  if (v.chosen && drawn.some((h) => h.id === v.chosen && h.top >= v.top - SLACK && h.top < v.bottom)) return v.chosen;
  const end = v.left === null || height === 0 ? 0 : Math.min(1, Math.max(0, 1 - v.left / height));
  const line = v.top + height / 3 + ((height * 2) / 3) * end;
  let cur = drawn[0]!.id;
  for (const h of drawn) if (h.top <= line) cur = h.id;
  return cur;
}
