import { validPath, type Block, type Markup, type TreeNode } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { claimedActions } from "./claims";
import { tabbedBody } from "./tabs-view";
import { splitForms } from "./forms";
import { defineOnce, drawBlock } from "./draw";
import { glyph } from "./format";
import { currentEntry, entryAction } from "./menu";
import { externalTarget, sameOriginPath } from "./paths";
import { actionBar, icon, lensFrame, toneMark } from "./ui";
import { viewOf, type ViewContext } from "./view";
import {
  CHECK_OK,
  checkLens,
  decodeNavV1,
  decodeRecordV1,
  decodePlacesV1,
  decorIcon,
  decorLooks,
  decorTone,
  lookMap,
  MAX_NAV_DEPTH,
  T,
  type PlacesV1,
} from "./vocab";
import { t } from "./i18n";
import { msg } from "@sourcehaven/halyard/lit";

/** The most options a switch offers (vocabulary 13). */
export const MAX_OPTIONS = 50;

/**
 * Registers the `halyard-components.nav@1` lens and the `halyard-components.places@1` block
 * (vocabulary 11.1). The lens draws its record@1 blocks as entries and
 * claims every page action: it draws them in its own "+" menu. icon@1
 * draws nothing itself; the lens reads it.
 */
export function registerMenu(r: Renderers): void {
  r.lens(
    T.nav,
    decodeNavV1,
    (it) => {
      const view = viewOf(it.host);
      const draw = (b: Block): unknown => drawBlock(viewOf(it.host), b);
      const { root, forms } = splitForms(view, it.root, () => false);
      return lensFrame(view, T.nav, html`${forms}${menuLens(view, root, draw)}`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.nav, page), placement: (_page, props) => props.placement },
  );
  r.decoration(T.icon, (p) => ({ ok: true, value: p as never, problems: [] }), (content) => html`${content}`);
  r.block(T.places, decodePlacesV1, (it) => switchBlock(viewOf(it.host), it.block, it.props));
}

const key = (n: TreeNode): string => n.block?.id ?? n.markup?.id ?? "";

/**
 * The sidebar: the switcher and presence first, with the page actions in a
 * "+" menu next to the switcher; at the head of the app's sidebar the app
 * draws the switcher and "+" menu in place of its name. Then each section
 * as a headed list of
 * entries. An unlabelled last section is the sidebar footer (Settings,
 * About, the user): it comes last with class `hy-side-footer`, so the app
 * can pin it at the bottom.
 */
function menuLens(view: ViewContext, root: TreeNode, draw: (b: Block) => unknown): TemplateResult {
  const page = view.page;
  const roots = root.children;
  const lead = roots.filter((n) => n.block);
  const switcher = lead.filter((n) => n.block!.type === T.places);
  const others = lead.filter((n) => n.block!.type !== T.places);
  const all = roots.filter((n) => n.markup);
  const actions = view.host.pageActions();
  const perf = page.subject ? { subject: page.subject } : {};
  const plus = actions.length ? moreMenu("plus", t("more"), actionBar(view, actions, perf, true, msg("pageActions"))) : nothing;
  const switches = repeat(switcher, key, (n) => draw(n.block!));
  // At the head of the app's sidebar, the switcher takes the place of the
  // app's name, with the "+" menu after it (vocabulary 11.1). There the app
  // already names the app, so the page title is left out.
  const atHead = switcher.length ? view.host.menuHead({ title: html`<div class="hy-menu-head-switch">${switches}</div>`, after: plus }) : view.host.menuHead();
  const head =
    atHead && switcher.length
      ? nothing
      : html`<div class="hy-menu-head">
          ${switches}
          ${switcher.length || atHead ? nothing : html`<span class="hy-menu-title">${page.title}</span>`}
          ${plus}
        </div>`;
  const leads = repeat(others, key, (n) => html`<div class="hy-menu-lead">${draw(n.block!)}</div>`);
  const shownHead = atHead && !switcher.length && !actions.length ? nothing : head;
  const side = (): unknown => tabbedBody(view, { children: all }, (node) => sideSections(view, node, draw));
  if (view.host.menuPlacement() === "top") {
    const bar = tabbedBody(view, { children: all }, (node) => barSections(view, node, draw));
    // A new version of the page may need another width, so the bar measures again.
    return html`<nav class="hy-menu-lens hy-menu-lens--top" aria-label=${page.title}>
      ${shownHead}
      <hyc-menubar .sig=${`${page.path}\n${page.position}`} .bar=${bar} .side=${side}></hyc-menubar>
      ${leads}
    </nav>`;
  }
  return html`<nav class="hy-menu-lens" aria-label=${page.title}>
    ${shownHead}
    ${leads}
    ${side()}
  </nav>`;
}

/** The entries of a section or group, with nested groups indented one level each, under their label if they have one. */
function sectionEntries(view: ViewContext, s: TreeNode, draw: (b: Block) => unknown, level = 0): unknown {
  return repeat(s.children, key, (c): unknown => {
    if (c.block) return c.block.type === T.record ? menuItem(view, c.block, level) : draw(c.block);
    // A group@1 inside indents its entries one level, under its label if it has one.
    if (!c.markup || level >= MAX_NAV_DEPTH) return nothing;
    return html`<div class="hy-menu-sub" data-hy-markup=${c.markup.id}>
      ${c.markup.label ? html`<h3 class="hy-menu-sub-head" style=${`padding-left: calc(var(--rl-space-2) + ${(level + 1) * 16}px)`}>${labelOf(c.markup)}</h3>` : nothing}
      ${sectionEntries(view, c, draw, level + 1)}
    </div>`;
  });
}

/** The unlabelled last section of a menu with more than one, or null. */
function footerOf(node: TreeNode): TreeNode | null {
  const last = node.children[node.children.length - 1];
  return node.children.length > 1 && last && !last.markup!.label ? last : null;
}

/** The sections of the sidebar form: each a headed list of entries, then the footer section. */
function sideSections(view: ViewContext, node: TreeNode, draw: (b: Block) => unknown): TemplateResult {
  const footer = footerOf(node);
  const sections = node.children.filter((n) => n !== footer);
  return html`
    <div class="hy-menu-sections">
      ${repeat(
        sections,
        key,
        (s) => html`<section class="hy-menu-group" data-hy-markup=${s.markup!.id}>
          ${sectionHead(view, s.markup!)}
          ${sectionEntries(view, s, draw)}
        </section>`,
      )}
    </div>
    ${footer
      ? html`<section class="hy-menu-group hy-menu-footer hy-side-footer" data-hy-markup=${footer.markup!.id}>
          ${actionBar(view, view.resolver.markupActions(footer.markup!.id), { subject: footer.markup!.id }, true)}
          ${sectionEntries(view, footer, draw)}
        </section>`
      : nothing}
  `;
}

/**
 * The sections of the top form, in one row: a labelled section is a
 * dropdown named after it, holding its entries and, at its foot, its
 * actions. The entries of an unlabelled section sit in the row; the
 * footer section comes last, at the end of the row.
 */
function barSections(view: ViewContext, node: TreeNode, draw: (b: Block) => unknown): TemplateResult {
  const footer = footerOf(node);
  const current = currentEntry(view.page, view.resolver, view.current);
  const holds = (n: TreeNode): boolean => n.block?.id === current || n.children.some(holds);
  const inline = (s: TreeNode, cls: string): TemplateResult => html`<div class=${cls} data-hy-markup=${s.markup!.id}>
    ${actionBar(view, view.resolver.markupActions(s.markup!.id), { subject: s.markup!.id }, true)}
    ${sectionEntries(view, s, draw)}
  </div>`;
  return html`${repeat(
    node.children.filter((n) => n !== footer),
    key,
    (s) => {
      const m = s.markup!;
      if (!m.label) return inline(s, "hy-menubar-inline");
      const label = labelOf(m);
      const bar = actionBar(view, view.resolver.markupActions(m.id), { subject: m.id }, true);
      const here = current !== "" && holds(s);
      return html`<details class="hy-menu hy-menubar-section" data-hy-markup=${m.id} @keydown=${closeOnEscape} @focusout=${closeOnLeave}>
        <summary class=${here ? "hy-menubar-button hy-menubar-button--current" : "hy-menubar-button"} aria-current=${here ? "true" : nothing}>
          <bdi class="hy-menubar-label">${label}</bdi>${icon("chevron-down", 14)}
        </summary>
        <div class="hy-menu-list hy-menubar-list" @click=${CLOSE_MENU}>
          ${sectionEntries(view, s, draw)}
          ${bar === nothing ? nothing : html`<div class="hy-menubar-actions">${bar}</div>`}
        </div>
      </details>`;
    },
  )}
  ${footer ? inline(footer, "hy-menubar-inline hy-menubar-footer") : nothing}`;
}

/** Closes the dropdown that focus left, when focus went outside it. */
function closeOnLeave(e: FocusEvent): void {
  const d = e.currentTarget as HTMLElement;
  const to = e.relatedTarget as Node | null;
  if (to && !d.contains(to)) d.removeAttribute("open");
}

/**
 * The head of a section: its label, with the section's actions in a "…"
 * menu at the end of the line (vocabulary 11.1). Without a label there is
 * no line to put the menu on, so the actions are buttons.
 */
function sectionHead(view: ViewContext, m: Markup): unknown {
  const bar = actionBar(view, view.resolver.markupActions(m.id), { subject: m.id }, true);
  if (!m.label) return bar;
  const label = labelOf(m);
  return html`<div class="hy-menu-group-row">
    <h2 class="hy-menu-group-head">${label}</h2>
    ${bar === nothing ? nothing : moreMenu("ellipsis", `${t("more")}: ${label}`, bar)}
  </div>`;
}

/** An icon button, named label, that opens a menu of actions. */
function moreMenu(glyphName: string, label: string, bar: unknown): TemplateResult {
  return html`<details class="hy-menu hy-menu-actions" @keydown=${closeOnEscape}>
    <summary class="hy-icon-button" aria-haspopup="true" aria-label=${label} title=${label}>${icon(glyphName)}</summary>
    <div class="hy-menu-list" @click=${CLOSE_MENU}>${bar}</div>
  </details>`;
}

/** Closes the `details` menu that holds the event target. */
function closeMenu(e: Event): void {
  (e.target as HTMLElement).closest("details")?.removeAttribute("open");
}

/** A capturing click listener: action buttons stop the click from bubbling. */
const CLOSE_MENU = { handleEvent: closeMenu, capture: true };

function closeOnEscape(e: KeyboardEvent): void {
  if (e.key !== "Escape") return;
  const d = e.currentTarget as HTMLElement;
  if (!d.hasAttribute("open")) return;
  d.removeAttribute("open");
  d.querySelector("summary")?.focus();
}

/**
 * Where an external entry opens (vocabulary 15), or null when it has none
 * or its `href` is not allowed. A same-origin entry is rebuilt from this
 * origin, so it cannot leave it; another origin must be an http(s) URL.
 */
export function externalLink(href: string, origin: string): { href: string; target: "same" | "new" } | null {
  const t = externalTarget(href, origin);
  if (!t) return null;
  if (t === "same") {
    let path = href;
    if (!href.startsWith("/")) {
      const u = new URL(href);
      path = u.pathname + u.search;
    }
    const same = sameOriginPath(path, origin);
    return same ? { href: same, target: "same" } : null;
  }
  const u = new URL(href);
  return u.protocol === "http:" || u.protocol === "https:" ? { href: u.href, target: "new" } : null;
}

function plainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * A record@1 on a nav@1 page: a sidebar entry with its icon@1, label and
 * badge, the record's field values coloured by its tone@1 or by looks@1 per
 * field. It is a real link to its first navigation action, so cmd-click
 * opens a new tab, or a browser link for an external `href` (vocabulary
 * 15). The entry whose path best matches the current screen is active. Its
 * other actions sit in a context menu, opened with a right click or the
 * menu key. level is how deep it sits in nested groups.
 */
function menuItem(view: ViewContext, block: Block, level: number): TemplateResult {
  const p = decodeRecordV1(block.props).value;
  const tone = decorTone(block.decor);
  const looks = lookMap(decorLooks(block.decor));
  const initial = p.fields.find((f) => f.field === "initial")?.value.trim();
  const badges = p.fields.filter((f) => f.field !== "initial" && f.value !== "");
  const r = view.resolver;
  const nav = entryAction(r, block.id);
  const to = nav ? r.fill(nav, block.id) : null;
  const external = p.href && typeof location !== "undefined" ? externalLink(p.href, location.origin) : null;
  const href = external?.href ?? (to ? view.href(to) : null);
  const active = currentEntry(view.page, r, view.current) === block.id;
  const others = r.blockActions(block.id).filter((a) => a !== nav);
  const perf = { subject: block.id };
  const cls = ["hy-nav-item", `hy-tone--${tone}`, active ? "hy-nav-item--active" : ""].filter(Boolean).join(" ");
  const click = (e: MouseEvent): void => {
    view.select(block.id);
    if (external || !nav || !plainClick(e)) return;
    e.preventDefault();
    view.run(nav, perf);
  };
  const menu = (e: MouseEvent): void => {
    if (!others.length) return;
    e.preventDefault();
    const list = (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(":scope > .hy-nav-menu");
    if (list) list.hidden = !list.hidden;
  };
  // Capturing, since action buttons stop the click from bubbling.
  const hide = { handleEvent: (e: Event): void => void ((e.currentTarget as HTMLElement).hidden = true), capture: true };
  return html`<div class="hy-nav-row" data-hy-menuitem=${block.id}>
    <a class=${cls}
      style=${level ? `padding-left: calc(var(--rl-space-2) + ${level * 16}px)` : nothing}
      data-level=${level || nothing}
      href=${href ?? nothing}
      tabindex=${href ? nothing : "0"}
      target=${external?.target === "new" ? "_blank" : nothing}
      rel=${external?.target === "new" ? "noopener noreferrer" : nothing}
      aria-current=${active ? "page" : nothing}
      aria-haspopup=${others.length ? "menu" : nothing}
      data-hy-block=${block.id}
      aria-keyshortcuts=${nav?.key ?? nothing}
      @click=${click}
      @focus=${() => view.select(block.id)}
      @contextmenu=${menu}>
      ${initial
        ? html`<span class="hy-nav-icon hy-nav-initial" aria-hidden="true">${initial}</span>`
        : icon(glyph(decorIcon(block.decor)), 16, "", "hy-nav-icon")}
      <bdi class="hy-nav-label" title=${itemName(block)}>${itemName(block)}</bdi>
      ${toneMark(tone, 12)}
      ${badges.map((f) => {
        const own = Object.prototype.hasOwnProperty.call(looks, f.field) ? looks[f.field]!.tone : undefined;
        return html`<span class="hy-nav-badge ${own ? `hy-tone--${own}` : ""}" aria-label=${f.label ? `${f.label}: ${f.value}` : f.value}
          ><span class="hy-nav-badge-dot" aria-hidden="true"></span>${f.value}</span>`;
      })}
    </a>
    ${others.length
      ? html`<div class="hy-menu-list hy-nav-menu" hidden @click=${hide}
          @keydown=${(e: KeyboardEvent) => e.key === "Escape" && hide.handleEvent(e)}>${actionBar(view, others, perf, true)}</div>`
      : nothing}
  </div>`;
}

/** One option of a switch with its index among all options. */
interface SwitchOption {
  label: string;
  path: string;
  i: number;
}

/**
 * A `halyard-components.places@1`: a picker of places, such as spaces (vocabulary 11.1). It
 * shows the selected option, or the block's label. Choosing another opens
 * its path as a new stack bottom; the app asks first when a form has
 * unsaved edits. Only the first 50 options count, and options with a bad
 * path are left out.
 */
function switchBlock(view: ViewContext, block: Block, p: PlacesV1): TemplateResult {
  const options = p.options
    .slice(0, MAX_OPTIONS)
    .map((o, i) => ({ label: o.label, path: o.path, i }))
    .filter((o) => validPath(o.path));
  const current = p.options[p.selected]?.label || itemName(block);
  return html`<hyc-switch .blockId=${block.id} .label=${itemName(block)} .current=${current} .options=${options}
    .selected=${p.selected} .choose=${(path: string) => view.open(path, "reset")}></hyc-switch>`;
}

/**
 * `<hyc-menubar>`: the top form of the menu, which keeps across redraws
 * whether it is collapsed. When the row of sections and entries does not
 * fit, the whole menu collapses into one "Menu" dropdown with the menu in
 * its sidebar form. The element remembers the width the row needed and
 * expands again when it has that room. A new page version (sig) measures
 * again. It measures after Lit updates, before the browser paints, so the
 * switch does not flicker. Light DOM.
 */
export class HycMenubar extends LitElement {
  static override properties = {
    sig: { attribute: false },
    bar: { attribute: false },
    side: { attribute: false },
    collapsed: { state: true },
  };
  declare sig: string;
  declare bar: unknown;
  declare side: () => unknown;
  declare collapsed: boolean;
  /** The width the expanded row needs, or 0 when not measured since the last sig. */
  private need = 0;
  private measured = "";
  private watch: ResizeObserver | null = null;

  constructor() {
    super();
    this.sig = "";
    this.bar = nothing;
    this.side = () => nothing;
    this.collapsed = false;
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== "undefined") {
      this.watch ??= new ResizeObserver(() => this.fit());
      this.watch.observe(this);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.watch?.disconnect();
  }

  protected override willUpdate(): void {
    // Another page version may need another width: try the row again.
    if (this.sig !== this.measured) {
      this.measured = this.sig;
      this.need = 0;
      this.collapsed = false;
    }
  }

  protected override updated(): void {
    this.fit();
  }

  /**
   * Collapses a row whose items need more than the room, or expands when
   * the room grows back to what they needed. The row does not clip, so its
   * dropdowns show; its need is the sum of its items and the gaps between.
   */
  private fit(): void {
    const room = this.clientWidth;
    if (!this.collapsed) {
      const row = this.querySelector<HTMLElement>(":scope > .hy-menubar-row");
      if (!row) return;
      const items = [...row.children] as HTMLElement[];
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      this.need = Math.ceil(items.reduce((sum, el) => sum + el.offsetWidth, 0) + gap * Math.max(0, items.length - 1));
      if (this.need > room) this.collapsed = true;
      return;
    }
    if (this.need > 0 && room >= this.need) this.collapsed = false;
  }

  protected override render(): TemplateResult {
    if (!this.collapsed) return html`<div class="hy-menubar-row">${this.bar}</div>`;
    return html`<details class="hy-menu hy-menubar-collapse" @keydown=${closeOnEscape} @focusout=${closeOnLeave}>
      <summary class="hy-menubar-button hy-menubar-menu">${icon("menu", 18)}<span class="hy-menubar-label">${msg("menu")}</span></summary>
      <div class="hy-menu-list hy-menubar-list hy-menubar-all" @click=${CLOSE_MENU}>${this.side()}</div>
    </details>`;
  }
}

defineOnce("hyc-menubar", HycMenubar);

/** `<hyc-switch>`: the switch picker, which keeps its open state across redraws. Light DOM. */
export class HycSwitch extends LitElement {
  static override properties = {
    blockId: { attribute: false },
    label: { attribute: false },
    current: { attribute: false },
    options: { attribute: false },
    selected: { attribute: false },
    choose: { attribute: false },
    open: { state: true },
  };
  declare blockId: string;
  declare label: string;
  declare current: string;
  declare options: SwitchOption[];
  declare selected: number;
  declare choose: (path: string) => void;
  declare open: boolean;

  constructor() {
    super();
    this.blockId = "";
    this.label = "";
    this.current = "";
    this.options = [];
    this.selected = -1;
    this.choose = () => {};
    this.open = false;
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.style.display = "contents";
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // A switch that leaves the page closes, so its outside listener never outlives it.
    this.setOpen(false);
  }

  private outside = (e: Event): void => {
    if (!this.contains(e.target as Node)) this.setOpen(false);
  };

  private setOpen(on: boolean): void {
    this.open = on;
    if (on) document.addEventListener("pointerdown", this.outside);
    else document.removeEventListener("pointerdown", this.outside);
  }

  private pick(o: SwitchOption): void {
    this.setOpen(false);
    if (o.i !== this.selected) this.choose(o.path);
  }

  private escape = (e: KeyboardEvent): void => {
    if (e.key === "Escape") this.setOpen(false);
  };

  protected override render(): TemplateResult {
    return html`<div class="hy-switch" data-hy-block=${this.blockId}>
      <button type="button" class="hy-switch-button" aria-haspopup="listbox" aria-expanded=${this.open ? "true" : "false"}
        aria-label=${switchName(this.label, this.current)} @click=${() => this.setOpen(!this.open)} @keydown=${this.escape}>
        ${icon("layout", 18)}
        ${this.label && this.label !== this.current ? html`<span class="hy-visually-hidden">${this.label}</span>` : nothing}
        <span class="hy-switch-label">${this.current}</span>
        ${icon("chevron-down", 14)}
      </button>
      ${this.open
        ? html`<ul class="hy-switch-list" role="listbox" aria-label=${this.label} @keydown=${this.escape}>
            ${this.options.map(
              (o) => html`<li role="option" aria-selected=${o.i === this.selected ? "true" : "false"}>
                <button type="button" class=${o.i === this.selected ? "hy-active" : ""} @click=${() => this.pick(o)}>
                  ${o.label}${o.i === this.selected ? icon("check", 14) : nothing}
                </button>
              </li>`,
            )}
          </ul>`
        : nothing}
    </div>`;
  }
}

/** The switch button's accessible name: "label: current", or just one when both are the same. */
export function switchName(label: string, current: string): string {
  return !label || label === current ? current : `${label}: ${current}`;
}

defineOnce("hyc-switch", HycSwitch);

declare global {
  interface HTMLElementTagNameMap {
    "hyc-switch": HycSwitch;
    "hyc-menubar": HycMenubar;
  }
}
