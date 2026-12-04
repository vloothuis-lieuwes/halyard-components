import { nameOf, type TreeNode } from "@sourcehaven/halyard";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { styleMap } from "lit/directives/style-map.js";
import { defineOnce, StateElement } from "./draw";
import { isTabbed } from "./tabs";
import { actionBar } from "./ui";
import { viewOf, type Part, type ViewContext } from "./view";
import { decodeTabV1 } from "./vocab";

let uids = 0;

/** The state of one tab bar: the tab the user chose, and an id for ARIA. */
export class TabsElement extends StateElement {
  chosen = "";
  readonly uid = `hyc-tabs-${++uids}`;
}
defineOnce("hyc-tabs", TabsElement);

/** Returns the open tab: the user's choice while it exists, else the one the server marks open, else the first. */
export function openTab(tabs: TreeNode[], chosen: string): TreeNode | null {
  return tabs.find((t) => t.markup!.id === chosen) ?? tabs.find((t) => decodeTabV1(t.markup!.props).value.open) ?? tabs[0] ?? null;
}

/**
 * A tab bar of sibling `tab@1` markup (vocabulary 11.5): label and count
 * per tab, one open at a time, the open tab's actions above its panel.
 * panel(node, open) draws a tab's content; closed panels stay in the
 * document but hidden. Choosing a closed tab runs its navigation action,
 * if it has one, so the server can fill it (vocabulary 1, 11.5).
 */
export function tabBar(view: ViewContext, tabs: TreeNode[], panel: (node: TreeNode, open: boolean) => Part): TemplateResult {
  const draw = (el: TabsElement): TemplateResult => {
    const ids = tabs.map((t) => t.markup!.id);
    const openId = openTab(tabs, el.chosen)?.markup!.id ?? "";
    const choose = (id: string): void => {
      if (id === openId) return;
      el.chosen = id;
      el.requestUpdate();
      const a = view.resolver.markupActions(id).find((x) => !x.submit && !!x.to && !x.form?.length);
      if (a) view.run(a, { subject: id });
    };
    const key = (e: KeyboardEvent): void => {
      const i = ids.indexOf(openId);
      const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -2;
      if (n < -1 || ids.length === 0) return;
      const id = ids[(n + ids.length) % ids.length]!;
      const bar = e.currentTarget as HTMLElement;
      choose(id);
      e.preventDefault();
      void el.updateComplete.then(() => [...bar.querySelectorAll<HTMLElement>("[data-tab]")].find((b) => b.dataset["tab"] === id)?.focus());
    };
    return html`<div class="hy-tabs">
      <div class="hy-tab-bar" role="tablist" @keydown=${key}>
        ${tabs.map((t) => {
          const m = t.markup!;
          const open = m.id === openId;
          const count = decodeTabV1(m.props).value.count;
          return html`<button id=${`${el.uid}-${m.id}`} type="button" role="tab" class="hy-tab ${open ? "hy-tab--open" : ""}" aria-selected=${open ? "true" : "false"}
            tabindex=${open ? 0 : -1} data-tab=${m.id} @click=${() => choose(m.id)}>${nameOf(m)}${count >= 0 ? html`<span class="hy-tab-count">${count}</span>` : nothing}</button>`;
        })}
      </div>
      ${tabs.map((t) => {
        const m = t.markup!;
        const open = m.id === openId;
        return html`<div class="hy-tab-panel" role="tabpanel" aria-labelledby=${`${el.uid}-${m.id}`} data-hy-markup=${m.id} style=${styleMap({ display: open ? "" : "none" })}>
          ${actionBar(view, view.resolver.markupActions(m.id), { subject: m.id }, true, nameOf(m))}
          ${panel(t, open)}
        </div>`;
      })}
    </div>`;
  };
  return html`<hyc-tabs .draw=${draw}></hyc-tabs>`;
}

/**
 * Draws a lens body over a page that may be tabbed. On a tabbed page every
 * root child is a tab: the tab bar shows, and the lens draws only the open
 * tab's subtree, as if it were the whole page (vocabulary 1). Otherwise
 * body draws the whole tree.
 */
export function tabbedBody(view: ViewContext, root: TreeNode, body: (node: TreeNode) => Part): Part {
  if (!isTabbed(root)) return body(root);
  return tabBar(view, root.children, (n, open) => (open ? body(n) : nothing));
}

/** Registers the layout of tabbed pages that no lens draws: the tab bar, and the list layout of the open tab. */
export function registerTabs(r: Renderers): void {
  r.layout((_page, root, host, list) => (isTabbed(root) ? tabbedBody(viewOf(host), root, (n) => list(n)) : null));
}
