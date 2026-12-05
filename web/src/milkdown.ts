/*
 * The Milkdown editor behind `longtext` inputs, as in rela's SPA. Loaded on
 * demand by mdeditor.ts, so pages without such an input do not pay for it.
 *
 * Safety: the editor reads and writes Markdown only. Raw HTML in the source
 * is a Milkdown `html` node, drawn as text. Images and links are drawn as
 * text too, so the editor never fetches a server-supplied URL or offers a
 * clickable link with a server-supplied target.
 */
import { defaultValueCtx, Editor, editorViewOptionsCtx, rootCtx } from "@milkdown/core";
import { history } from "@milkdown/plugin-history";
import { listener, listenerCtx } from "@milkdown/plugin-listener";
import { commonmark } from "@milkdown/preset-commonmark";
import { gfm } from "@milkdown/preset-gfm";
import type { Mark, Node } from "@milkdown/prose/model";
import { replaceAll } from "@milkdown/utils";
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
    .use(history)
    .use(listener)
    .create();
  return {
    setMarkdown: (md) => editor.action(replaceAll(md, true)),
    focus: () => (mount.querySelector(".hyc-md-content") as HTMLElement | null)?.focus(),
    destroy: () => void editor.destroy(),
  };
};
