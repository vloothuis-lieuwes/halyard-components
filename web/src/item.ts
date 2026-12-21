import { decodeGroupV1 } from "./vocab.gen";
import { actionForm, isLayout, type Action, type Markup, type TreeNode } from "@sourcehaven/halyard";
import type { Renderers, View } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { claimedActions } from "./claims";
import { applyQuery, impliedForm, pageForms, splitForms, type PageForm } from "./forms";
import { decorations } from "./decor";
import { defineOnce, drawBlock, StateElement, splitLead } from "./draw";
import { segments } from "./tabs";
import { tabBar, tabbedBody } from "./tabs-view";
import { actionBar, decorBox, lensFrame, linkList, markupHead } from "./ui";
import { PageIndex, viewOf, type Part, type ViewContext } from "./view";
import { CHECK_OK, checkLens, decodeItemV1, isImplied, isPageForm, markupProps, partFolds, T } from "./vocab";
import { placeGrid, placeStack } from "./place";
import { styleMap } from "lit/directives/style-map.js";
import { navigateOf } from "./navigate";
import { navBar, navFrame, NavState } from "./navigate-view";
import { t } from "./i18n";
import { dragSource, dropZone } from "./itemdrop";
import { asideActions, drawnForms, hasLeadingAsides, isAside, leadingAsides, wellFormed } from "./aside";

/**
 * What the parts of one drawn body need to know of its asides (vocabulary
 * 11.9): the forms drawn with it, the page forms drawn above the body
 * among them, the leading asides the side column draws, and the form
 * actions of asides drawn in place that the lens draws with their form
 * instead, by form id.
 */
interface Side {
  forms: Set<string>;
  /** The forms drawn in the body itself, where in-place asides' buttons move to. */
  bodyForms: Set<string>;
  pageForms: ReadonlySet<string>;
  lifted: ReadonlySet<TreeNode>;
  moved: Map<string, { aside: string; actions: Action[] }[]>;
}

/**
 * The asides of the drawn body node, an untabbed root or an open tab:
 * lifted ones keep their form actions, the others move them to their
 * form. A tab bar below node gets its own Side for its open tab.
 */
function sideOf(view: ViewContext, node: TreeNode, pageForms: ReadonlySet<string>, lifted: ReadonlySet<TreeNode> = new Set()): Side {
  const bodyForms = drawnForms(node);
  const forms = new Set([...pageForms, ...bodyForms]);
  const moved: Side["moved"] = new Map();
  const walk = (nodes: readonly TreeNode[]): void => {
    for (const n of nodes) {
      if (n.markup?.kind === T.tab) continue;
      if (isAside(n) && wellFormed(n) && !lifted.has(n)) {
        const id = n.markup!.id;
        for (const a of asideActions(view.resolver.markupActions(id), forms, bodyForms).moved) {
          const f = actionForm(a)!;
          const list = moved.get(f) ?? [];
          const at = list.find((x) => x.aside === id);
          if (at) at.actions.push(a);
          else list.push({ aside: id, actions: [a] });
          moved.set(f, list);
        }
      }
      walk(n.children);
    }
  };
  walk(node.children);
  return { forms, bodyForms, pageForms, lifted, moved };
}

/** A heading of level 2 to 6 for depth, as markupHead draws one. */
function asideTitle(label: string, depth: number): TemplateResult {
  const level = Math.min(6, depth + 2);
  return level === 2
    ? html`<h2 class="hyc-aside-title">${label}</h2>`
    : level === 3
      ? html`<h3 class="hyc-aside-title">${label}</h3>`
      : level === 4
        ? html`<h4 class="hyc-aside-title">${label}</h4>`
        : html`<h5 class="hyc-aside-title">${label}</h5>`;
}

/**
 * Draws a well-formed aside (vocabulary 11.9): unlabelled, its children
 * only; labelled, a group named by its label with a small heading, its
 * children and its markup actions. The heading is left out when it repeats
 * the label of the first block. In place, the aside's form actions are
 * drawn with their form instead.
 */
function asidePart(r: Renderers, view: ViewContext, el: ItemElement, n: TreeNode, depth: number, side: Side, inPlace: boolean): TemplateResult {
  const m = n.markup!;
  const kids = itemParts(r, view, el, n.children, depth + 1, undefined, side);
  if (isLayout(m)) return html`<div class="hyc-aside">${kids}</div>`;
  const label = m.label!.trim();
  const first = PageIndex.blocksIn(n)[0]?.label?.trim() ?? "";
  const { own } = asideActions(view.resolver.markupActions(m.id), side.forms, inPlace ? side.bodyForms : undefined);
  // A group, not a region: the side column is the one landmark.
  return html`<div class="hyc-aside hyc-aside--labelled" role="group" aria-label=${label || nothing} data-hy-markup=${m.id}>
    ${label && label !== first ? asideTitle(label, depth) : nothing}
    ${kids}
    ${actionBar(view, own, { subject: m.id }, false, label || undefined)}
  </div>`;
}

/**
 * Whether form markup m has the same label as its enclosing section or tab
 * (trimmed, exact text). Like a form label that repeats the page title
 * (core 6.5), the lens then hides the visible label; the form element keeps
 * it as its accessible name.
 */
export function repeatsSectionLabel(m: Markup, section: string | undefined): boolean {
  const label = m.label?.trim() ?? "";
  return label !== "" && label === (section ?? "").trim();
}

/** Number variables as a style map. */
function asStyle(vars: Record<string, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)]));
}

/**
 * The state of an item lens: per part with a twisty, the user's choice and
 * the `collapsed` prop it was made against (vocabulary 2).
 */
export class ItemElement extends StateElement {
  /** The block being dragged onto a section or group, or "" (vocabulary 3, Drop on item pages). */
  dragId = "";
  /** The drop zone under the pointer, or "". */
  over = "";
  folds: Record<string, { prop: boolean; closed: boolean }> = {};
  /** The reading aids (vocabulary 11.8). */
  readonly nav = new NavState(this);
  private readonly onTab = (): void => this.nav.schedule();

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("hyc-tab-change", this.onTab);
    if (typeof window !== "undefined") window.addEventListener("scroll", this.nav.onScroll, { capture: true, passive: true });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("hyc-tab-change", this.onTab);
    if (typeof window !== "undefined") window.removeEventListener("scroll", this.nav.onScroll, { capture: true });
    this.nav.disconnect();
  }

  protected override updated(): void {
    this.nav.afterUpdate();
  }

  /** Whether the part is drawn closed: the user's choice while the prop is unchanged, else the prop. */
  closed(id: string, prop: boolean): boolean {
    const f = this.folds[id];
    if (!f) return prop;
    if (f.prop !== prop) {
      // An edit frame that changes the prop drops the user's choice.
      delete this.folds[id];
      return prop;
    }
    return f.closed;
  }

  /** Drops the choice for a part that has no twisty now. */
  forget(id: string): void {
    delete this.folds[id];
  }

  setClosed(id: string, prop: boolean, closed: boolean): void {
    this.folds = { ...this.folds, [id]: { prop, closed } };
    this.requestUpdate();
  }
}
defineOnce("hyc-item", ItemElement);

/** Draws the sections and parts of an item page; sibling tabs are one tab bar (vocabulary 11.5). */
function itemNodes(r: Renderers, view: ViewContext, el: ItemElement, nodes: TreeNode[], depth: number, side: Side, section?: string, bar?: Part): View[] {
  // The change stepper stands before the first top-level part with a diff.
  const at = bar ? nodes.findIndex((n) => !!n.markup && PageIndex.blocksIn(n).some((b) => b.type === T.diff)) : -1;
  const out = itemParts(r, view, el, nodes, depth, section, side);
  if (at >= 0) out.splice(at, 0, bar!);
  return out;
}

function itemParts(r: Renderers, view: ViewContext, el: ItemElement, nodes: TreeNode[], depth: number, section: string | undefined, side: Side): View[] {
  const folds = new Map(partFolds(nodes).map((f, i) => [nodes[i]!, f]));
  return segments(nodes).map((seg) => {
    // An open tab below the body draws its own asides and forms (vocabulary 11.9).
    if (seg.kind === "tabs") return tabBar(view, seg.tabs, (n) => html`${itemNodes(r, view, el, n.children, depth + 1, sideOf(view, n, side.pageForms), n.markup?.label)}`);
    const n = seg.node;
    // Form markup is drawn by the core client, so a form inside a section
    // gets the core's inputs, buttons and autosave (core 6.5, 6.5.4). The
    // core draws the form's label; the stylesheet hides it in a wrapper:
    // for everyone when it repeats the label above it, and for the eye only
    // when it is implied.
    if (isPageForm(n)) {
      const tree = view.tree([n]);
      const wrap = repeatsSectionLabel(n.markup!, section) ? "hyc-form-repeats-section" : impliedForm(n) ? "hyc-form-implied" : "";
      const form = wrap ? html`<div class=${wrap}>${tree}</div>` : tree;
      // Buttons of asides drawn in place follow the form's inputs (vocabulary 11.9).
      const moved = side.moved.get(n.markup!.id) ?? [];
      return moved.length ? html`${form}${moved.map((x) => html`<div class="hyc-form-moved">${actionBar(view, x.actions, { subject: x.aside })}</div>`)}` : form;
    }
    if (isAside(n) && wellFormed(n)) return asidePart(r, view, el, n, depth, side, true);
    // Layout markup, such as a grid, arranges its children and is no part
    // of its own (vocabulary 16). The lens draws the children, so each
    // block keeps the lens's look and its own buttons.
    if (n.markup && isLayout(n.markup) && (n.markup.kind === T.grid || n.markup.kind === T.stack)) {
      const p = n.markup.kind === T.grid ? placeGrid(n.markup.props, n.children) : placeStack(n.markup.props, n.children);
      return html`<ul class="hy-blocks hy-placed ${p.class}" style=${styleMap(asStyle(p.vars))} data-hy-markup=${n.markup.id}>
        ${n.children.map((c, i) => html`<li class="hy-cell ${p.cells[i]?.class ?? ""}" style=${styleMap(asStyle(p.cells[i]?.vars ?? {}))}>${itemParts(r, view, el, [c], depth, section, side)}</li>`)}
      </ul>`;
    }
    if (n.markup) {
      const m = n.markup;
      // A part with a twisty draws its children only while it is open (vocabulary 2, `collapsed`).
      const pf = folds.get(n) ?? { foldable: false, collapsed: false };
      if (!pf.foldable) el.forget(m.id);
      const closed = pf.foldable && el.closed(m.id, pf.collapsed);
      const fold = pf.foldable ? { open: !closed, toggle: () => el.setClosed(m.id, pf.collapsed, !closed) } : undefined;
      const implied = (m.kind === T.section || m.kind === T.group) && !fold && isImplied(m.decor);
      const widget = m.kind === T.group && m.label && !implied ? decodeGroupV1(m.props).value.relationList : "";
      if ((widget === "inline" || widget === "list") && n.children.every(child => child.block && (child.block.type === T.record || child.block.type === T.entry))) {
        return decorBox(decorations("markup", m.kind, m.decor), html`
          <section class="hy-item-section hy-relations hy-relations--${widget}" data-hy-section=${m.id}>
            ${markupHead(view, m, { level: depth + 2, fold, actions: false, shown: n.children.length })}
            ${closed ? nothing : html`<div class="hy-relation-items">
              ${n.children.map(({ block }) => html`${drawBlock(view, block!, { relation: block!.type === T.record })}${linkList(view, block!.id, t("related"), true)}`)}
              ${actionBar(view, view.resolver.markupActions(m.id), { subject: m.id }, true)}
            </div>`}
          </section>`);
      }
      const zone = m.kind === T.section || m.kind === T.group ? dropZone(view, el, m.id) : null;
      return decorBox(
        decorations("markup", m.kind, m.decor),
        html`<section class="${depth === 0 ? "hy-item-section" : "hy-item-part"} hy-tone--${markupProps(m).tone} ${closed ? "hy-closed" : ""} ${zone?.cls ?? ""}" data-hy-section=${m.id}
          @dragenter=${zone?.enter ?? nothing} @dragover=${zone?.enter ?? nothing} @dragleave=${zone?.leave ?? nothing} @drop=${zone?.drop ?? nothing}>
          ${zone?.hint ?? nothing}
          ${markupHead(view, m, { shown: PageIndex.blocksIn(n).length, level: depth + 2, fold, implied, offer: isAside(n) ? (as) => asideActions(as, side.forms).own : undefined })}
          ${closed ? nothing : itemNodes(r, view, el, n.children, depth + 1, side, implied ? undefined : m.label)}
        </section>`,
      );
    }
    if (!n.block) return nothing;
    // A block's links are drawn where the block stands, once: with the block they come from.
    return html`${dragSource(view, el, n.block.id, drawBlock(view, n.block))}${linkList(view, n.block.id, t("related"), true)}`;
  });
}

/**
 * The `halyard-components.item@1` lens over one tree: its parts in page
 * order. No block is special by its position (vocabulary 1, Item pages).
 * The leading asides in side.lifted are drawn by the side column and left
 * out here.
 */
function item(r: Renderers, view: ViewContext, root: TreeNode, el: ItemElement, side: Side, bar?: Part): TemplateResult {
  // An open tab is the section of its children: a form that repeats the tab's label hides it.
  const section = root.markup?.kind === T.tab ? root.markup.label : undefined;
  const nodes = side.lifted.size ? root.children.filter((n) => !side.lifted.has(n)) : root.children;
  return html`<div class="hy-item">${itemNodes(r, view, el, nodes, 0, side, section, bar)}</div>`;
}

/** The side column's asides: one landmark named by the client, the lifted asides in block order (vocabulary 11.9). */
function asideColumn(r: Renderers, view: ViewContext, el: ItemElement, side: Side): Part {
  if (!side.lifted.size) return nothing;
  return html`<aside class="hyc-asides hy-item" aria-label=${t("details")}>${[...side.lifted].map((n) => asidePart(r, view, el, n, 0, side, false))}</aside>`;
}

/** Two version choices and the offered swap action share one control.
 * Leave other forms, including additional actions, with core. */
function comparison(view: ViewContext, body: TreeNode) {
  for (const f of pageForms(view.resolver, body)) {
    if (!f.query || f.submit || f.fields.length !== 2 || !f.fields.every(x => x.type === "choice" && x.choices.length)) continue;
    const actions = view.resolver.markupActions(f.id);
    const swap = actions.find(a => a.kind === "open" && !a.form && a.props?.["icon"] === "swap");
    if (swap && actions.length === 2 && actions.includes(f.query)) return { f, swap };
  }
  return null;
}

function compareControls(view: ViewContext, f: PageForm, swap: Action): TemplateResult {
  const select = (field: PageForm["fields"][number]) => html`<select name=${field.name} aria-label=${field.label}
    @change=${(e: Event) => {
      const row = (e.currentTarget as HTMLSelectElement).closest(".hyc-compare")!;
      const values = Object.fromEntries([...row.querySelectorAll("select")].map(s => [s.name, s.value]));
      applyQuery(view, f, values);
    }}>
    ${field.choices.map(c => html`<option value=${c.value} ?selected=${c.value === field.value}>${c.label}</option>`)}
  </select>`;
  return html`<div class="hyc-compare" role="group" aria-label=${f.label}>
    <span class="hyc-compare-label">${f.label}</span>
    ${select(f.fields[0]!)}
    <button type="button" class="hy-icon-button" data-action=${swap.id} aria-label=${swap.label} title=${swap.label}
      @click=${() => view.run(swap, { subject: f.id })}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
        <path d="M1 2l12 12m-5 0h5V9M1 14l5-5m3-3 4-4H8m5 0v5"/>
      </svg>
    </button>
    ${select(f.fields[1]!)}
  </div>`;
}

/** Registers the `halyard-components.item@1` lens. */
export function registerItem(r: Renderers): void {
  r.lens(
    T.item,
    decodeItemV1,
    (it) => {
      const view = viewOf(it.host);
      const { root: body, lead } = splitLead(view, it.root);
      const offer = navigateOf(view.page);
      const pair = offer.changes ? comparison(view, body) : null;
      const { root, forms } = splitForms(view, body, f => f.id === pair?.f.id);
      // Page forms are drawn above the body, so an aside's button may name them (vocabulary 11.9).
      const pageForms = new Set(body.children.filter(isPageForm).map((n) => n.markup!.id));
      // The reading aids sit inside the open tab: the tab bar comes first,
      // and the contents column starts under it.
      const draw = (el: ItemElement) => {
        el.nav.offer = offer;
        el.nav.compare = pair ? compareControls(view, pair.f, pair.swap) : undefined;
        el.nav.root = root;
        el.nav.asides = hasLeadingAsides(root);
        return tabbedBody(view, root, (node) => {
          if (!el.nav.framed) return item(r, view, node, el, sideOf(view, node, pageForms));
          // Leading asides go to the side column when wide (vocabulary 11.9).
          const side = sideOf(view, node, pageForms, new Set(el.nav.wide ? leadingAsides(node.children) : []));
          // With changes, the stepper stands before the first of them in the body; a lifted aside is not in it.
          const inline = !pair && offer.changes && node.children.some((n) => !side.lifted.has(n) && PageIndex.blocksIn(n).some((b) => b.type === T.diff));
          return navFrame(el.nav, item(r, view, node, el, side, inline ? navBar(el.nav) : undefined), inline, asideColumn(r, view, el, side));
        });
      };
      return lensFrame(view, T.item, html`${lead}${forms}<hyc-item .draw=${draw}></hyc-item>`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.item, page) },
  );
}
