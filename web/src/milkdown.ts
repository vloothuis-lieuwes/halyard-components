/*
 * The Milkdown editor behind `longtext` inputs, as in rela's SPA. Loaded on
 * demand by mdeditor.ts, so pages without such an input do not pay for it.
 *
 * Safety: the editor reads and writes Markdown only. Raw HTML in the source
 * is a Milkdown `html` node, drawn as text. An HTML comment is a writing
 * hint from a template: it is drawn as a faint, non-editable hint showing
 * its inner text, as in rela's SPA, and written back byte for byte. Images and links are drawn as
 * text too, so the editor never fetches a server-supplied URL or offers a
 * clickable link with a server-supplied target.
 *
 * Writes: a change reaches the form only after the user's first key
 * press, input, paste, drop or cut in the editor, a suggestion pick or
 * a toolbar edit,
 * never when the editor loads or reformats the text
 * (core 6.5). Top-level blocks the user did not change keep their original
 * text (mdmerge.ts).
 */
import { defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, parserCtx, remarkCtx, rootCtx, schemaCtx, serializerCtx } from "@milkdown/core";
import { history } from "@milkdown/plugin-history";
import { commonmark } from "@milkdown/preset-commonmark";
import { gfm } from "@milkdown/preset-gfm";
import { Fragment, type Mark, type Node } from "@milkdown/prose/model";
import { Plugin, TextSelection, type Transaction } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";
import { $node, $prose, $remark, replaceAll } from "@milkdown/utils";
import { pressOf, setLink, toolCommands, toolState } from "./mdcommands";
import type { EditorFactory } from "./mdeditor";
import { mergeMarkdown, type MergeSource } from "./mdmerge";

const textImage = (node: Node): { dom: HTMLElement } => {
  const dom = document.createElement("span");
  dom.className = "hyc-md-image";
  dom.textContent = `![${String(node.attrs["alt"] ?? "")}](${String(node.attrs["src"] ?? "")})`;
  return { dom };
};

const textLink = (mark: Mark): { dom: HTMLElement } => {
  const dom = document.createElement("span");
  dom.className = "hyc-md-link";
  dom.title = String(mark.attrs["href"] ?? "");
  return { dom };
};

/** Matches a string that is exactly one HTML comment. The body may not hold `-->`, so `<!-- a --> b <!-- c -->` does not match. */
const COMMENT = /^<!--((?:(?!-->)[\s\S])*)-->$/;

/** The text inside an HTML comment, or null when value is not exactly one comment. */
export function commentBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = COMMENT.exec(value);
  return m ? m[1]! : null;
}

interface MdastNode {
  type?: string;
  value?: unknown;
  children?: MdastNode[];
}

function retypeComments(node: MdastNode): void {
  if (node.type === "html" && commentBody(node.value) !== null) node.type = "hycComment";
  for (const c of node.children ?? []) retypeComments(c);
}

/**
 * Renames `html` nodes that are exactly one comment to `hycComment`, so the
 * comment node below claims them instead of the preset's `html` node. It runs
 * after the preset's own transformer, which wraps a comment that stands alone
 * in a paragraph.
 */
const commentRemark = $remark("hycComment", () => () => (tree: unknown) => retypeComments(tree as MdastNode));

/**
 * An HTML comment: an inline atom that keeps the comment's source in
 * `value`. It is drawn as a faint hint with the inner text (a text node,
 * never parsed as HTML) and can be selected and deleted as a whole.
 */
const commentNode = $node("hycComment", () => ({
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  attrs: { value: { default: "" } },
  parseDOM: [{ tag: "span[data-type=\"hyc-comment\"]", getAttrs: (dom) => ({ value: (dom as HTMLElement).dataset["value"] ?? "" }) }],
  toDOM: (node) => {
    const value = String(node.attrs["value"]);
    const body = commentBody(value) ?? value;
    const label = body.trim();
    const block = body.includes("\n");
    return ["span", { "data-type": "hyc-comment", "data-value": value, class: block ? "hyc-md-comment hyc-md-comment--block" : "hyc-md-comment", title: label }, label];
  },
  parseMarkdown: {
    match: ({ type }) => type === "hycComment",
    runner: (state, node, type) => {
      state.addNode(type, { value: node["value"] as string });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "hycComment",
    runner: (state, node) => {
      state.addNode("html", undefined, String(node.attrs["value"]));
    },
  },
}));

/** The source ranges of the top-level blocks of text, when they match doc one to one. */
function sourceOf(text: string, doc: Node, parse: (md: string) => Node, ranges: readonly (readonly [number, number])[] | null): MergeSource<Node> | null {
  if (!ranges || ranges.length !== doc.childCount) return null;
  const blocks: Node[] = [];
  for (let i = 0; i < doc.childCount; i++) {
    const [a, b] = ranges[i]!;
    // Each block's own source must parse to that block, else the ranges do not describe the document.
    const one = parse(text.slice(a, b));
    if (one.childCount !== 1 || !sameBlock(one.firstChild!, doc.child(i))) return null;
    blocks.push(doc.child(i));
  }
  return { text, blocks, ranges };
}

/** The UTF-16 ranges of the top-level nodes of text as remark parses it, or null. */
function blockRanges(parse: (md: string) => { children?: { position?: { start: { offset?: number }; end: { offset?: number } } }[] }, text: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const c of parse(text).children ?? []) {
    const a = c.position?.start.offset;
    const b = c.position?.end.offset;
    if (a === undefined || b === undefined) return null;
    out.push([a, b]);
  }
  return out;
}

/** The view behind an editor's element, for tests. */
export const viewOf = new WeakMap<HTMLElement, EditorView>();

/** Mounts a Milkdown editor in mount with initial Markdown. */
export const milkdownEditor: EditorFactory = async (mount, initial, hooks) => {
  let loading = false;
  // Set by the user's first input; a change before it is the editor's own.
  let touched = false;
  // Whether the next change comes from a typed character, which may open a suggestion list.
  let typed = false;
  let loaded = { text: initial, ranges: null as [number, number][] | null, source: undefined as MergeSource<Node> | null | undefined };
  let ready = false;
  const watch = $prose(
    () =>
      new Plugin({
        view: () => ({
          update: (view, prev) => {
            if (!ready || loading) return;
            hooks.update?.();
            if (view.state.doc.eq(prev.doc)) {
              hooks.select();
              return;
            }
            if (!touched) return;
            hooks.change(markdown(view.state.doc), typed);
            typed = false;
          },
        }),
      }),
  );
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, mount);
      ctx.set(defaultValueCtx, initial);
      ctx.update(editorViewOptionsCtx, (o) => ({
        ...o,
        attributes: { class: "hyc-md-content", role: "textbox", "aria-multiline": "true" },
        nodeViews: { ...o.nodeViews, image: textImage },
        markViews: { link: textLink },
      }));
    })
    .use(commonmark)
    .use(gfm)
    .use([commentRemark, commentNode].flat())
    .use(history)
    .use(watch)
    .create();
  const view = editor.ctx.get(editorViewCtx);
  viewOf.set(view.dom, view);
  const parse = editor.ctx.get(parserCtx);
  const serialize = editor.ctx.get(serializerCtx);
  const schema = editor.ctx.get(schemaCtx);
  const remark = editor.ctx.get(remarkCtx);
  const load = (text: string): void => {
    loaded = { text, ranges: blockRanges((md) => remark.parse(md) as never, text), source: undefined };
  };
  load(initial);
  // The document of the last load, which the loaded text's source ranges describe.
  let loadedDoc = view.state.doc;
  const markdown = (doc: Node): string => {
    if (loaded.source === undefined) loaded.source = sourceOf(loaded.text, loadedDoc, parse as (md: string) => Node, loaded.ranges);
    const run = (blocks: readonly Node[]): string => serialize(schema.topNodeType.create(null, blocks as Node[]));
    if (loaded.source) return mergeMarkdown(loaded.source, nodes(doc), run);
    // No source ranges: an unchanged document is the loaded text, else the editor writes it whole.
    return doc.eq(loadedDoc) ? loaded.text : serialize(doc);
  };
  const onInput = (e: Event): void => {
    touched = true;
    if (e.type === "beforeinput") {
      const ie = e as InputEvent;
      typed = ie.inputType === "insertText" && !ie.isComposing;
    } else if (e.type !== "keydown") typed = false;
  };
  const events = ["beforeinput", "keydown", "paste", "drop", "cut"];
  for (const t of events) view.dom.addEventListener(t, onInput);
  ready = true;
  const commands = toolCommands(schema);
  /** A toolbar edit is the user's. */
  const edit = (tr: Transaction): void => {
    touched = true;
    typed = false;
    view.dispatch(tr);
  };
  return {
    dom: view.dom,
    tools: {
      state: () => toolState(view.state, commands),
      run: (id) => void pressOf(commands[id], view.state)(view.state, edit, view),
      link: (href) => void setLink(view.state, href, edit),
    },
    setMarkdown: (md) => {
      loading = true;
      try {
        editor.action(replaceAll(md, true));
      } finally {
        loading = false;
      }
      load(md);
      loadedDoc = view.state.doc;
    },
    focus: () => view.focus(),
    destroy: () => {
      for (const t of events) view.dom.removeEventListener(t, onInput);
      void editor.destroy();
    },
    before: () => {
      const sel = view.state.selection;
      const $h = sel.$head;
      if (!sel.empty || view.composing || !$h.parent.isTextblock || $h.parent.type.spec.code) return null;
      return $h.parent.textBetween(0, $h.parentOffset, undefined, "\ufffc");
    },
    replaceBefore: (start, insert) => {
      const state = view.state;
      const $h = state.selection.$head;
      const before = $h.parent.textBetween(0, $h.parentOffset, undefined, "\ufffc");
      const from = $h.start() + Array.from(before).slice(0, start).join("").length;
      const parsed = parse(insert) as Node;
      // An insert that is one paragraph goes in as its inline content; anything else as plain text.
      const one = parsed.childCount === 1 && parsed.firstChild!.type.name === "paragraph" ? parsed.firstChild!.content : null;
      const content = one ?? (insert ? Fragment.from(schema.text(insert)) : Fragment.empty);
      const tr = state.tr.replaceWith(from, $h.pos, content);
      tr.setSelection(TextSelection.create(tr.doc, from + content.size)).scrollIntoView();
      touched = true;
      typed = false;
      view.dispatch(tr);
      view.focus();
    },
  };
};

function nodes(doc: Node): Node[] {
  const out: Node[] = [];
  doc.forEach((n) => void out.push(n));
  return out;
}

/** Whether a and b are the same block, apart from a heading's id, which the editor fills in after parsing. */
function sameBlock(a: Node, b: Node): boolean {
  return a.hasMarkup(b.type, { ...b.attrs, ...("id" in a.attrs ? { id: a.attrs["id"] } : {}) }, b.marks) && a.content.eq(b.content);
}
