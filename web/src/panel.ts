import { html, nothing } from "lit";
import type { Action, Page } from "@sourcehaven/halyard";
import type { Host, View } from "@sourcehaven/halyard/lit";
import { icon, actionButton } from "./ui";
import { viewOf } from "./view";

/** One entry of {@link downloadMenu}: a download@1 action, the block it runs on, and the entry's text. */
export interface DownloadItem {
  action: Action;
  subject: string;
  label: string;
}

/**
 * A titled group of download@1 actions (vocabulary 19.2) for a menu. The
 * download kind fetches, saves and reports failure itself. Without items it
 * draws nothing, so the page keeps drawing the actions where they are.
 */
export function downloadMenu(host: Host, title: string, items: DownloadItem[]) {
  if (!items.length) return nothing;
  return html`<div class="hy-menu-section hyc-exports" role="group" aria-label=${title}>
    <div class="hy-menu-heading">${title}</div>
    ${items.map(({ action, subject, label }) => html`<button type="button" class="hy-menu-item" data-action=${action.id}
      @click=${(e: Event) => {
        const menu = (e.currentTarget as HTMLElement).closest("details");
        if (menu) menu.open = false;
        host.perform(action, subject);
      }}>${icon("download", 14)}${label}</button>`)}
  </div>`;
}

function closeMenu(e: Event) {
  if ((e.target as Element).closest(".hyc-exports")) return;
  if ((e.target as Element).closest("button, a")) (e.currentTarget as HTMLElement).closest("details")?.removeAttribute("open");
}

function expandButton(host: Host, expand: { label: string; to?: string }) {
  const path = expand.to;
  if (!path) return nothing;
  // A normal region action keeps same-path query changes inside the panel.
  return html`<button type="button" class="hy-icon-button" title=${expand.label} aria-label=${expand.label}
      @click=${() => host.open(path)}>${icon("maximize-2", 16)}</button>`;
}

export function expandOnly(_page: Page, host: Host) {
  const expand = host.pageActions().find(a => a.id === "open-page");
  return expand ? expandButton(host, expand) : nothing;
}

export interface PanelShortcut {
  icon: string;
  action: Action;
  subject: string;
}

/** Compose a region toolbar using the host’s offered actions and export menu. */
export function panelActions(host: Host, shortcuts: PanelShortcut[], exports: View = nothing) {
  const actions = host.pageActions();
  const expand = actions.find(a => a.id === "open-page");
  if (!expand?.to) return nothing;
  const other = actions.filter(a => a !== expand);
  const view = viewOf(host);
  const draw = (a: typeof other[number]) => actionButton(view, a, {}, true);
  const menu = host.menuItems;
  const label = document.documentElement.lang === "nl" ? "Acties" : "Actions";
  return html`<div class="hy-region-actions">
    ${shortcuts.map(({ icon: name, action, subject }) => html`<button type="button" class="hy-icon-button"
      data-action=${action.id} title=${action.label} aria-label=${action.label} @click=${() => host.perform(action, subject)}>${icon(name, 16)}</button>`)}
    ${other.length || exports !== nothing ? html`<details class="hy-menu">
      <summary class="hy-icon-button" aria-label=${label} title=${label}>${icon("ellipsis", 18)}</summary>
      <div class="hy-menu-list" @click=${{ handleEvent: closeMenu, capture: true }}>
        ${menu ? menu(other, draw, exports) : [other.map(draw), exports]}
      </div>
    </details>` : nothing}
    ${expandButton(host, expand)}
  </div>`;
}
