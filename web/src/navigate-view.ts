import type { TreeNode } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { t } from "./i18n";
import { classOf } from "./layout";
import { buildNav, currentEntry, keepChange, pathTo, RECOUNT_MS, type NavChange, type NavModel, type NavOffer } from "./navigate";
import { openTab } from "./tabs-view";
import { icon } from "./ui";
import type { Part } from "./view";
import { partFolds } from "./vocab";

/**
 * The reading aids of an item page in the web client (vocabulary 11.8):
 * the contents as a column at the end side when the page is `expanded` or
 * wider and as a popover below that, and the change stepper in the page's
 * toolbar. They read the drawn page and never move the view on a frame.
 * Labels and change text are drawn as text; element ids are the client's
 * own, and server ids are only compared, never used as DOM ids.
 */

/** What the aids need of the item element that holds them. */
export interface NavHost extends HTMLElement {
  requestUpdate(): void;
  readonly updateComplete: Promise<boolean>;
  closed(id: string, prop: boolean): boolean;
  setClosed(id: string, prop: boolean, closed: boolean): void;
}

const EMPTY: NavModel = { entries: [], changes: [], entriesCut: false, changesCut: false, incomplete: false };
let uids = 0;

/** The state of the aids of one item element. */
export class NavState {
  compare: TemplateResult | undefined;
  offer: NavOffer = { contents: false, changes: false };
  /** The body as drawn, set on every redraw. */
  root: TreeNode | null = null;
  model: NavModel = EMPTY;
  /** The index of the current change, -1 before the first move or after it went away. */
  cur = -1;
  change: NavChange | null = null;
  /** The id of the current entry. */
  entry = "";
  /** The entry the user chose, kept current until the user scrolls, and the scroll position it was chosen at. */
  private chosen = "";
  private chosenAt = 0;
  /** The element that scrolls the body, or null for the window; found again on each count. */
  private area: HTMLElement | null = null;
  /** The drawn headings by markup id, kept until the next redraw. */
  private heads: Map<string, HTMLElement> | null = null;
  wide = false;
  /** Whether the page has a leading aside (vocabulary 11.9): the side column then shows without the aids too. */
  asides = false;
  contentsOpen = false;
  listOpen = false;
  announce = "";
  readonly uid = `hyc-nav-${++uids}`;
  private pending = "";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = -Infinity;
  private sig = "";
  private observer: ResizeObserver | null = null;
  private observed: Element | null = null;
  private frame = 0;

  constructor(private readonly host: NavHost) {}

  redraw(): void {
    this.host.requestUpdate();
  }

  get active(): boolean {
    return this.offer.contents || this.offer.changes;
  }

  /** Whether the body is drawn in the frame with a side column: with the aids or with asides. */
  get framed(): boolean {
    return this.active || this.asides;
  }

  /** After each redraw: count again soon, keep the mark, and watch the width. */
  afterUpdate(): void {
    this.heads = null;
    if (!this.framed) return;
    if (this.active) {
      this.schedule();
      this.mark();
    }
    this.watchWidth();
  }

  /** Counts again at most once per RECOUNT_MS. */
  schedule(): void {
    if (this.timer !== null) return;
    const wait = Math.max(0, this.last + RECOUNT_MS - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.recount();
    }, wait);
  }

  /** Counts the drawn body, keeps the current change when it is still there, and redraws when something changed. */
  recount(): void {
    this.last = Date.now();
    if (!this.root) return;
    this.area = scrollArea(this.host);
    const model = buildNav(this.root, (tabs) => this.openTab(tabs));
    if (this.change) {
      this.cur = keepChange(this.change, model.changes);
      this.change = this.cur >= 0 ? model.changes[this.cur]! : null;
    }
    const sig = JSON.stringify([model, this.cur]);
    const announce = this.pending;
    this.pending = "";
    if (sig !== this.sig || announce) {
      this.sig = sig;
      this.model = model;
      if (announce) this.announce = announce;
      this.host.requestUpdate();
    }
    this.updateEntry();
  }

  /** The open tab of a run of tabs, as its tab bar shows it. */
  private openTab(tabs: TreeNode[]): TreeNode | null {
    const first = tabs[0]?.markup?.id;
    const bar = [...this.host.querySelectorAll<HTMLElement>(".hy-tab[data-tab]")].find((b) => b.dataset["tab"] === first)?.closest(".hy-tab-bar");
    const open = bar?.querySelector<HTMLElement>('.hy-tab[aria-selected="true"]')?.dataset["tab"];
    return tabs.find((n) => n.markup?.id === open) ?? openTab(tabs, "");
  }

  /** Steps to the next (1) or previous (-1) change. Before the first move, previous goes to the last. */
  step(d: 1 | -1): void {
    const m = this.model.changes.length;
    if (m === 0) return;
    const i = this.cur < 0 && d < 0 ? m - 1 : Math.max(0, Math.min(m - 1, this.cur + d));
    void this.goToChange(i);
  }

  /** Makes change i current, marks it and moves the view to it. */
  async goToChange(i: number): Promise<void> {
    const c = this.model.changes[i];
    if (!c) return;
    this.cur = i;
    this.change = c;
    this.listOpen = false;
    this.sig = JSON.stringify([this.model, this.cur]);
    this.pending = t("changeNofM", i + 1, this.model.changes.length);
    this.reveal(c.block);
    this.host.requestUpdate();
    await this.host.updateComplete;
    const target = this.mark();
    target?.scrollIntoView?.({ block: "center" });
    this.schedule();
  }

  /** Moves the view and the focus to the heading of entry id, and makes it current. */
  async goToEntry(id: string): Promise<void> {
    this.contentsOpen = false;
    this.entry = id;
    this.chosen = "";
    this.reveal(id);
    this.host.requestUpdate();
    await this.host.updateComplete;
    const head = this.headings().get(id);
    if (!head) return;
    // The heading itself: the nearest section may belong to an outer part.
    head.scrollIntoView?.({ block: "start" });
    // A toolbar that wrapped to more lines than the scroll margin allows for still covers the heading.
    const bar = this.host.querySelector(".hyc-nav-bar")?.getBoundingClientRect();
    const over = bar && bar.height > 0 ? bar.bottom - head.getBoundingClientRect().top : 0;
    if (over > 0) (this.area ?? window).scrollBy?.(0, -over);
    // The choice starts after the move, so the move does not end it.
    this.chosen = id;
    this.chosenAt = this.scrollTop();
    const target = head.querySelector<HTMLElement>(".hy-fold") ?? head.querySelector<HTMLElement>(".hy-mtitle");
    if (!target) return;
    if (!target.matches("button")) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }

  /**
   * The drawn heading of each markup by id: the lens and the core draw
   * one .hy-mhead per markup. Server ids are compared, never put in a
   * selector.
   */
  private headings(): Map<string, HTMLElement> {
    // The core redraws a form on its own, so a cached heading may be gone.
    if (this.heads && [...this.heads.values()].every((h) => h.isConnected)) return this.heads;
    const out = new Map<string, HTMLElement>();
    for (const h of this.host.querySelectorAll<HTMLElement>(".hy-mhead[data-hy-markup]")) {
      const id = h.dataset["hyMarkup"] ?? "";
      if (!out.has(id)) out.set(id, h);
    }
    this.heads = out;
    return out;
  }

  /** Opens the closed parts around block or markup id, and id itself. */
  private reveal(id: string): void {
    if (!this.root) return;
    const path = pathTo(this.root, id);
    if (!path) return;
    let parent: TreeNode = this.root;
    for (const n of path) {
      const i = parent.children.indexOf(n);
      const f = partFolds(parent.children)[i];
      const m = n.markup;
      if (m && f?.foldable && this.host.closed(m.id, f.collapsed)) this.host.setClosed(m.id, f.collapsed, false);
      parent = n;
    }
  }

  private byData(selector: string, key: string, id: string): HTMLElement | null {
    return [...this.host.querySelectorAll<HTMLElement>(selector)].find((e) => e.dataset[key] === id) ?? null;
  }

  /** Marks the current change in its diff and returns the element marked. */
  mark(): HTMLElement | null {
    for (const e of this.host.querySelectorAll(".hyc-change--current")) {
      e.classList.remove("hyc-change--current");
      e.removeAttribute("aria-current");
    }
    const c = this.change;
    if (!c) return null;
    const fig = this.byData("figure.hy-diff[data-hy-block]", "hyBlock", c.block);
    if (!fig) return null;
    const target = fig.querySelectorAll<HTMLElement>("[data-hyc-change]")[c.index] ?? renderedTarget(fig, this.model.changes.filter((x) => x.block === c.block), c.index) ?? fig;
    target.classList.add("hyc-change--current");
    target.setAttribute("aria-current", "true");
    return target;
  }

  private scrollTop(): number {
    return this.area ? this.area.scrollTop : window.scrollY;
  }

  /** Finds the current entry from the drawn headings and the view (vocabulary 11.8), and redraws when it changed. */
  updateEntry(): void {
    if (!this.offer.contents || this.model.entries.length === 0) return;
    // A scroll by the user ends a choice; the move to the chosen heading does not.
    // The area changes when the layout does, such as at the narrow breakpoint.
    if (this.area && this.area.scrollHeight <= this.area.clientHeight) this.area = scrollArea(this.host);
    if (this.chosen && Math.abs(this.scrollTop() - this.chosenAt) > 8) this.chosen = "";
    const heads = this.headings();
    const area = this.area;
    const box = area ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    let top = Math.max(0, box.top);
    const bottom = Math.min(window.innerHeight, box.bottom);
    // The app's header and a stuck toolbar hide what is under them.
    top += parseFloat(getComputedStyle(this.host).getPropertyValue("--hy-sticky-top")) || 0;
    const bar = this.host.querySelector(".hyc-nav-bar")?.getBoundingClientRect();
    if (bar && bar.height > 0 && bar.top <= top + 1) top = Math.max(top, bar.bottom);
    const se = area ?? document.scrollingElement;
    const left = se && se.scrollHeight > se.clientHeight ? Math.max(0, se.scrollHeight - se.clientHeight - se.scrollTop) : null;
    const topOf = (h: HTMLElement | undefined): number | null => (h && h.getClientRects().length > 0 ? h.getBoundingClientRect().top : null);
    const cur = currentEntry({ heads: this.model.entries.map((e) => ({ id: e.id, top: topOf(heads.get(e.id)) })), top, bottom, left, chosen: this.chosen });
    if (cur !== this.entry) {
      this.entry = cur;
      this.host.requestUpdate();
    }
  }

  /** Reads the scroll position at most once a frame. */
  readonly onScroll = (e: Event): void => {
    // Other scrolling boxes, such as the side column, do not move the body.
    if (e.target instanceof Element && e.target !== this.area && !e.target.contains(this.host)) return;
    if (this.frame || typeof requestAnimationFrame === "undefined") return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.updateEntry();
    });
  };

  private watchWidth(): void {
    const box = this.host.querySelector(".hyc-nav");
    if (!box || box === this.observed || typeof ResizeObserver === "undefined") return;
    this.observer ??= new ResizeObserver((es) => {
      const w = es[0]?.contentRect.width ?? 0;
      const wide = ["expanded", "wide"].includes(classOf(w));
      if (wide !== this.wide) {
        this.wide = wide;
        this.contentsOpen = false;
        this.host.requestUpdate();
      }
    });
    if (this.observed) this.observer.unobserve(this.observed);
    this.observer.observe(box);
    this.observed = box;
  }

  disconnect(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.observer?.disconnect();
    this.observer = null;
    this.observed = null;
  }
}

/** The nearest ancestor of el that is styled to scroll vertically, or null for the window. */
function scrollArea(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if (y === "auto" || y === "scroll") return p;
  }
  return null;
}

/** How many units past the last match the search for a change looks. */
const LOOKAHEAD = 50;

/**
 * The element of a rendered Markdown diff that holds change k of its
 * block: the top-level block with marked text, found in order by the
 * change's first word. Each change looks at most LOOKAHEAD units ahead, so
 * the work is linear in the changes and units.
 */
function renderedTarget(fig: HTMLElement, changes: NavChange[], k: number): HTMLElement | null {
  const md = fig.querySelector(".hy-diff-md");
  if (!md) return null;
  const units = [...md.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !!e.querySelector("ins, del, [data-op]"));
  if (units.length === 0) return null;
  const texts = units.map((u) => [...u.querySelectorAll("ins, del, [data-op]")].map((x) => x.textContent ?? "").join(" "));
  let at = 0;
  for (let j = 0; j <= k && j < changes.length; j++) {
    const c = changes[j]!;
    const probe = (c.ins.trim() || c.del.trim()).split(/\s+/u)[0] ?? "";
    for (let i = at; i < Math.min(texts.length, at + LOOKAHEAD); i++) {
      if (texts[i]!.includes(probe)) {
        at = i;
        break;
      }
    }
  }
  return units[at] ?? null;
}

/**
 * The toolbar: the contents button when narrow, and the change stepper.
 * A lens may draw it inside the body, before the first change, and pass
 * inline to navFrame.
 */
export function navBar(nav: NavState): TemplateResult {
  const { offer } = nav;
  return html`<div class="hyc-nav-bar" role="toolbar" aria-label=${t("pageNavigation")}>
    ${offer.contents && !nav.wide ? contentsButton(nav) : nothing}
    ${offer.changes ? stepper(nav) : nothing}
    <span class="hy-visually-hidden" aria-live="polite">${nav.announce}</span>
  </div>`;
}

/**
 * The aids around the body: the toolbar (unless the body holds it), the
 * side column when wide, and the body. The side column holds the lifted
 * asides (vocabulary 11.9) above the contents. It comes before the body in
 * the DOM, as the leading asides come first in block order, and CSS grid
 * places it at the end side.
 */
export function navFrame(nav: NavState, body: Part, inline = false, asides: Part = nothing): TemplateResult {
  const { offer } = nav;
  const close = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !(nav.contentsOpen || nav.listOpen)) return;
    const which = nav.contentsOpen ? "contents" : "list";
    nav.contentsOpen = nav.listOpen = false;
    nav.announce = "";
    e.stopPropagation();
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-hyc-open="${which}"]`)?.focus();
    nav.redraw();
  };
  const contents = offer.contents && nav.wide;
  return html`<div class="hyc-nav ${nav.wide ? "hyc-nav--wide" : ""}" @keydown=${close}>
    ${inline || !nav.active ? nothing : navBar(nav)}
    ${nav.wide
      ? html`<div class="hyc-side">
          ${asides}
          ${contents
            ? html`<nav class="hyc-nav-aside" aria-labelledby=${`${nav.uid}-title`}>
                <h2 class="hyc-nav-title hy-visually-hidden" id=${`${nav.uid}-title`}>${t("contents")}</h2>
                ${contentsList(nav)}
              </nav>`
            : nothing}
        </div>`
      : nothing}
    <div class="hyc-nav-main">${body}</div>
  </div>`;
}

function contentsButton(nav: NavState): TemplateResult {
  const id = `${nav.uid}-contents`;
  return html`<div class="hyc-nav-pop">
    <button type="button" class="hyc-nav-button" data-hyc-open="contents" aria-expanded=${nav.contentsOpen ? "true" : "false"} aria-controls=${id}
      @click=${() => {
        nav.contentsOpen = !nav.contentsOpen;
        nav.listOpen = false;
        nav.redraw();
      }}>${icon("list", 14)}${t("contents")}</button>
    ${nav.contentsOpen ? html`<div class="hyc-popover hyc-nav-popover" id=${id}>${contentsList(nav)}</div>` : nothing}
  </div>`;
}

/** The entries: first-level entries with the entries below them nested. Changed entries are bold and say so. */
function contentsList(nav: NavState): TemplateResult {
  const { entries, entriesCut } = nav.model;
  const groups: { head: (typeof entries)[number]; kids: typeof entries }[] = [];
  for (const e of entries) {
    if (e.level === 0 || groups.length === 0) groups.push({ head: e, kids: [] });
    else groups[groups.length - 1]!.kids.push(e);
  }
  const item = (e: (typeof entries)[number]): TemplateResult => html`<button type="button" class="hyc-nav-entry hyc-nav-entry--level${e.level} ${e.changed ? "hyc-nav-entry--changed" : ""}"
      aria-current=${e.id === nav.entry ? "location" : nothing} @click=${() => void nav.goToEntry(e.id)}>
      ${e.changed ? html`<strong>${e.label}</strong><span class="hy-visually-hidden">, ${t("changed")}</span>` : e.label}
    </button>`;
  return html`<ul class="hyc-nav-list">
      ${groups.map(
        (g) => html`<li>
          ${item(g.head)}
          ${g.kids.length ? html`<ul>${g.kids.map((k) => html`<li>${item(k)}</li>`)}</ul>` : nothing}
        </li>`,
      )}
    </ul>
    ${entriesCut ? html`<p class="hyc-nav-note">${t("listIncomplete")}</p>` : nothing}`;
}

/** Previous, "n of m", next, and the list of changes. */
function stepper(nav: NavState): TemplateResult {
  const { changes, incomplete, changesCut } = nav.model;
  const m = changes.length;
  if (nav.compare && !m) return nav.compare;
  const status = m === 0 ? t("noChanges") : nav.cur >= 0 || (nav.compare && m === 1) ? t("changeNofM", Math.max(1, nav.cur + 1), m) : t("changeCount", m);
  const counter = html`<span class="hyc-nav-status">${status}${incomplete || changesCut ? html` <span class="hyc-nav-incomplete">${t("incomplete")}</span>` : nothing}</span>`;
  const id = `${nav.uid}-changes`;
  return html`<div class="hyc-nav-changes" role="group" aria-label=${t("changes")}>
    ${nav.compare ?? html`<span class="hyc-nav-compare" aria-hidden="true">${t("compare")}</span>`}
    <div class="hyc-nav-box">
      <button type="button" class="hy-icon-button" data-hyc-step="previous" aria-label=${t("previousChange")} title=${t("previousChange")}
        ?disabled=${m === 0 || nav.cur === 0} @click=${() => nav.step(-1)}>${icon(nav.compare ? "arrow-up" : "chevron-up")}</button>
      ${nav.compare ? nothing : counter}
      <button type="button" class="hy-icon-button" data-hyc-step="next" aria-label=${t("nextChange")} title=${t("nextChange")}
        ?disabled=${m === 0 || nav.cur === m - 1} @click=${() => nav.step(1)}>${icon(nav.compare ? "arrow-down" : "chevron-down")}</button>
      <div class="hyc-nav-pop">
        <button type="button" class="hyc-nav-button" data-hyc-open="list" aria-expanded=${nav.listOpen ? "true" : "false"} aria-controls=${id} ?disabled=${m === 0}
          @click=${() => {
            nav.listOpen = !nav.listOpen;
            nav.contentsOpen = false;
            nav.redraw();
          }}>${nav.compare ? counter : t("changeList")}${icon("chevron-down", 14)}</button>
        ${nav.listOpen
          ? html`<ol class="hyc-popover hyc-nav-popover hyc-nav-changelist" id=${id}>
              ${changes.map(
                (c, i) => html`<li>
                  <button type="button" aria-current=${i === nav.cur ? "true" : nothing} @click=${() => void nav.goToChange(i)}>
                    ${c.section ? html`<span class="hyc-nav-section">${c.section}</span>` : nothing}<span class="hyc-nav-text">${c.text}</span>
                  </button>
                </li>`,
              )}
            </ol>`
          : nothing}
      </div>
    </div>
  </div>`;
}
