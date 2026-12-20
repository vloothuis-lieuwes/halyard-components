import { html, nothing } from "lit";
import { validPath, type Action, type Link, type Page } from "@sourcehaven/halyard";
import type { Host, View } from "@sourcehaven/halyard/lit";
import { icon, actionButton } from "./ui";
import { viewOf } from "./view";

/** Keep the original links available if any download cannot be rendered. */
export function downloadMenu(host: Host, title: string, links: Link[], labelFor: (link: Link) => string) {
  const files = host.files();
  if (!files || !links?.length || links.some(l => typeof l.props?.path !== "string" || !validPath(l.props.path))) return nothing;
  const error = document.documentElement.lang === "nl" ? "Download mislukt" : "Download failed";
  return html`<div class="hy-menu-section hyc-exports" role="group" aria-label=${title}>
    <div class="hy-menu-heading">${title}</div>
    ${links.map(link => {
      const label = labelFor(link);
      return html`<button type="button" class="hy-menu-item" role="menuitem" data-link=${link.id}
        @click=${async (e: Event) => {
          const button = e.currentTarget as HTMLButtonElement;
          const alert = button.nextElementSibling as HTMLElement;
          alert.hidden = true;
          button.disabled = true;
          try {
            await files.download(String(link.props!.path), String(link.props!.name ?? ""));
            button.closest("details")?.removeAttribute("open");
          } catch {
            alert.hidden = false;
          } finally {
            button.disabled = false;
          }
        }}>${icon("download", 14)}${label}</button>
        <span class="hy-field-problem" role="alert" hidden>${error}</span>`;
    })}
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
