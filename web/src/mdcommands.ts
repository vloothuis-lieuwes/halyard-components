/*
 * The commands behind the Markdown editor's toolbar (mdtoolbar.ts), as
 * ProseMirror commands on the editor's schema. Loaded with milkdown.ts.
 *
 * Each block button toggles: pressed again where its block is active, it
 * undoes it, as in rela's SPA. A command run without dispatch tells whether
 * it would do anything, which disables the button where it would not.
 */
import { lift, setBlockType, toggleMark, wrapIn } from "@milkdown/prose/commands";
import { redo, redoDepth, undo, undoDepth } from "@milkdown/prose/history";
import type { Mark, MarkType, Node, NodeType, Schema } from "@milkdown/prose/model";
import { liftListItem, wrapInList } from "@milkdown/prose/schema-list";
import type { Command, EditorState, Transaction } from "@milkdown/prose/state";
import type { ToolId, ToolState } from "./mdtoolbar";

/** Whether the block at the selection's start, or one around it, is of type with attrs. */
function inBlock(state: EditorState, type: NodeType | undefined, attrs?: Record<string, unknown>): boolean {
  if (!type) return false;
  const $f = state.selection.$from;
  for (let d = $f.depth; d > 0; d--) {
    const n = $f.node(d);
    if (n.type === type && (!attrs || Object.entries(attrs).every(([k, v]) => n.attrs[k] === v))) return true;
  }
  return false;
}

/** Whether mark is on at the selection: in the stored marks or at the caret, else anywhere in the range. */
function markOn(state: EditorState, type: MarkType | undefined): boolean {
  if (!type) return false;
  const { empty, $from, from, to } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}

/** The list items the selection touches, without the items of lists nested in them. */
function listItems(state: EditorState, item: NodeType): { pos: number; node: Node }[] {
  const { $from, from, to, empty } = state.selection;
  if (empty) {
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === item) return [{ pos: $from.before(d), node: $from.node(d) }];
    return [];
  }
  const out: { pos: number; node: Node }[] = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type !== item) return true;
    out.push({ pos, node });
    return false;
  });
  return out;
}

/** A task item is a list item whose `checked` is set, to true or false. */
const isTask = (n: Node): boolean => n.attrs["checked"] != null;

/** Turns the selected list items into task items, or back when they all are; outside a list, makes a task list. */
function toggleTasks(schema: Schema): Command {
  const item = schema.nodes["list_item"];
  const bullets = schema.nodes["bullet_list"];
  return (state, dispatch) => {
    if (!item || !bullets) return false;
    const items = listItems(state, item);
    if (items.length) {
      if (!dispatch) return true;
      const on = items.some((i) => !isTask(i.node));
      const tr = state.tr;
      for (const i of items) tr.setNodeMarkup(i.pos, undefined, { ...i.node.attrs, checked: on ? (i.node.attrs["checked"] ?? false) : null });
      dispatch(tr);
      return true;
    }
    let wrapped: Transaction | null = null;
    if (!wrapInList(bullets)(state, dispatch ? (tr) => void (wrapped = tr) : undefined)) return false;
    if (!dispatch || !wrapped) return true;
    const tr: Transaction = wrapped;
    for (const i of listItems(state.apply(tr), item)) tr.setNodeMarkup(i.pos, undefined, { ...i.node.attrs, checked: false });
    dispatch(tr);
    return true;
  };
}

/** Inserts a thematic break in place of the selection. */
function insertRule(schema: Schema): Command {
  const hr = schema.nodes["hr"];
  return (state, dispatch) => {
    if (!hr) return false;
    if (dispatch) dispatch(state.tr.replaceSelectionWith(hr.create()).scrollIntoView());
    return true;
  };
}

interface Tool {
  /** Whether the formatting is on at the selection; absent for a tool that only acts. */
  on?: (s: EditorState) => boolean;
  /** The command that applies the formatting. */
  apply: Command;
  /** The command that removes it, where it is on; else apply runs again. */
  remove?: Command;
}

/** The toolbar's commands on schema. */
export function toolCommands(schema: Schema): Record<Exclude<ToolId, "link">, Tool> {
  const m = schema.marks;
  const n = schema.nodes;
  const mark = (t: MarkType | undefined): Tool => ({ on: (s) => markOn(s, t), apply: t ? toggleMark(t) : () => false });
  const para = n["paragraph"]!;
  const heading = (level: number): Tool => ({
    on: (s) => inBlock(s, n["heading"], { level }),
    apply: n["heading"] ? setBlockType(n["heading"], { level }) : () => false,
    remove: setBlockType(para),
  });
  const list = (t: NodeType | undefined): Tool => ({
    on: (s) => inBlock(s, t),
    apply: t ? wrapInList(t) : () => false,
    remove: n["list_item"] ? liftListItem(n["list_item"]) : undefined,
  });
  return {
    strong: mark(m["strong"]),
    emphasis: mark(m["emphasis"]),
    strike: mark(m["strike_through"]),
    code: mark(m["inlineCode"]),
    h1: heading(1),
    h2: heading(2),
    h3: heading(3),
    bullet: list(n["bullet_list"]),
    ordered: list(n["ordered_list"]),
    task: { on: (s) => (n["list_item"] ? listItems(s, n["list_item"]).some((i) => isTask(i.node)) : false), apply: toggleTasks(schema) },
    quote: { on: (s) => inBlock(s, n["blockquote"]), apply: n["blockquote"] ? wrapIn(n["blockquote"]) : () => false, remove: lift },
    codeBlock: { on: (s) => inBlock(s, n["code_block"]), apply: n["code_block"] ? setBlockType(n["code_block"]) : () => false, remove: setBlockType(para) },
    hr: { apply: insertRule(schema) },
    undo: { apply: (s, d) => undoDepth(s) > 0 && undo(s, d) },
    redo: { apply: (s, d) => redoDepth(s) > 0 && redo(s, d) },
  };
}

/** The command a press of tool runs in state: the removal where the formatting is on. */
export function pressOf(tool: Tool, state: EditorState): Command {
  return tool.remove && tool.on?.(state) ? tool.remove : tool.apply;
}

/** The link at the selection: its href and its whole range in the text block. A caret at a link's edge, or a selection that touches it, is in it. */
export function linkAt(state: EditorState): { href: string; from: number; to: number } | null {
  const type = state.schema.marks["link"];
  if (!type) return null;
  const { $from, from, to, empty } = state.selection;
  const start = $from.start();
  const runs: { mark: Mark; from: number; to: number }[] = [];
  $from.parent.forEach((child, offset) => {
    const mark = type.isInSet(child.marks);
    const a = start + offset;
    const last = runs.at(-1);
    if (mark && last && last.to === a && last.mark.eq(mark)) last.to = a + child.nodeSize;
    else if (mark) runs.push({ mark, from: a, to: a + child.nodeSize });
  });
  const run = runs.find((r) => (empty ? r.from <= from && from <= r.to : r.from < to && from < r.to));
  return run ? { href: String(run.mark.attrs["href"] ?? ""), from: run.from, to: run.to } : null;
}

/** The state of every tool in state. */
export function toolState(state: EditorState, tools: Record<Exclude<ToolId, "link">, Tool>): ToolState {
  const on = new Set<ToolId>();
  const off = new Set<ToolId>();
  for (const [id, tool] of Object.entries(tools) as [Exclude<ToolId, "link">, Tool][]) {
    if (tool.on?.(state)) on.add(id);
    if (!pressOf(tool, state)(state)) off.add(id);
  }
  const link = linkAt(state);
  if (link) on.add("link");
  else if (!state.schema.marks["link"] || state.selection.$from.parent.type.spec.code) off.add("link");
  return { on, off, href: link?.href ?? null };
}

/**
 * Sets the link at the selection to href, or removes it when href is null.
 * A link the selection is in or touches changes as a whole. With no
 * selection and no link, href is inserted as linked text.
 */
export function setLink(state: EditorState, href: string | null, dispatch: (tr: Transaction) => void): boolean {
  const type = state.schema.marks["link"];
  if (!type) return false;
  const at = linkAt(state);
  const { from, to, empty } = state.selection;
  const a = Math.min(at?.from ?? from, from);
  const b = Math.max(at?.to ?? to, to);
  const tr = state.tr;
  if (href === null) {
    if (!at) return false;
    tr.removeMark(a, b, type);
  } else if (empty && !at) {
    tr.insert(from, state.schema.text(href, [type.create({ href })]));
  } else {
    tr.removeMark(a, b, type).addMark(a, b, type.create({ href }));
  }
  dispatch(tr.scrollIntoView());
  return true;
}
