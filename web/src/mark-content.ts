import { html, nothing } from "lit";
import type { Page } from "@sourcehaven/halyard";
import type { Host } from "@sourcehaven/halyard/lit";
import { T } from "./vocab";
import { viewOf } from "./view";
import { markdown } from "./markdown";

export function commentContent(page: Page, id: string, host: Host) {
  if (!id) return nothing;
  const message = page.blocks.find(b => b.type === T.message && b.props?.mark === id);
  const { markdown: source, text } = message?.props ?? {};
  if (typeof source === "string" && source) {
    return html`<div class="hyc-mark-comment">${markdown(viewOf(host), source)}</div>`;
  }
  return typeof text === "string" && text ? html`<p class="hyc-mark-comment">${text}</p>` : nothing;
}
