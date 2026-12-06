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
 */
import { defaultValueCtx, Editor, editorViewOptionsCtx, rootCtx } from "@milkdown/core";
import { history } from "@milkdown/plugin-history";
import { listener, listenerCtx } from "@milkdown/plugin-listener";
import { commonmark } from "@milkdown/preset-commonmark";
import { gfm } from "@milkdown/preset-gfm";
import type { Mark, Node } from "@milkdown/prose/model";
import { $node, $remark, replaceAll } from "@milkdown/utils";
import type { EditorFactory } from "./mdeditor";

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

/** Mounts a Milkdown editor in mount with initial Markdown; onChange gets the Markdown after each edit. */
export const milkdownEditor: EditorFactory = async (mount, initial, onChange, label) => {
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, mount);
      ctx.set(defaultValueCtx, initial);
      ctx.update(editorViewOptionsCtx, (o) => ({
        ...o,
        attributes: { class: "hyc-md-content", role: "textbox", "aria-multiline": "true", ...(label ? { "aria-label": label } : {}) },
        nodeViews: { ...o.nodeViews, image: textImage },
        markViews: { link: textLink },
      }));
      ctx.get(listenerCtx).markdownUpdated((_ctx, md, prev) => {
        if (md !== prev) onChange(md);
      });
    })
    .use(commonmark)
    .use(gfm)
    .use([commentRemark, commentNode].flat())
    .use(history)
    .use(listener)
    .create();
  return {
    setMarkdown: (md) => editor.action(replaceAll(md, true)),
    focus: () => (mount.querySelector(".hyc-md-content") as HTMLElement | null)?.focus(),
    destroy: () => void editor.destroy(),
  };
};
