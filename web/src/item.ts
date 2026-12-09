import { isLayout, nameOf, type Markup, type TreeNode } from "@sourcehaven/halyard";
import type { Renderers, View } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { claimedActions } from "./claims";
import { splitForms } from "./forms";
import { decorations } from "./decor";
import { markdown } from "./markdown";
import { defineOnce, drawBlock, StateElement, splitLead } from "./draw";
import { segments } from "./tabs";
import { tabBar, tabbedBody } from "./tabs-view";
import { actionBar, decorBox, editActionOf, editCorner, fieldControls, lensFrame, linkList, markupHead, toneMark } from "./ui";
import { PageIndex, problemsAbout, viewOf, type Part, type ViewContext } from "./view";
import { blockProps, CHECK_OK, checkLens, decodeItemV1, lookOf, isPageForm, markupProps, partFolds, T } from "./vocab";
import { fieldText } from "./format";
import { placeGrid, placeStack } from "./place";
import { styleMap } from "lit/directives/style-map.js";
import { navigateOf } from "./navigate";
import { navBar, navFrame, NavState } from "./navigate-view";
import { t } from "./i18n";

/**
 * Whether form markup m has the same label as its enclosing section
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
 * Whether the header's name repeats the page title, which the client
 * already shows above the page (trimmed, exact text). The lens then draws
 * no second title, as it hides a form label that repeats its section.
 */
export function repeatsTitle(name: string, title: string | undefined): boolean {
  return name.trim() !== "" && name.trim() === (title ?? "").trim();
}

/**
 * The state of an item lens: per part with a twisty, the user's choice and
 * the `collapsed` prop it was made against (vocabulary 2).
 */
export class ItemElement extends StateElement {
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
function itemNodes(r: Renderers, view: ViewContext, el: ItemElement, nodes: TreeNode[], depth: number, section?: string, bar?: Part): View[] {
  // The change stepper stands before the first top-level part with a diff.
  const at = bar ? nodes.findIndex((n) => !!n.markup && PageIndex.blocksIn(n).some((b) => b.type === T.diff)) : -1;
  const out = itemParts(r, view, el, nodes, depth, section);
  if (at >= 0) out.splice(at, 0, bar!);
  return out;
}

function itemParts(r: Renderers, view: ViewContext, el: ItemElement, nodes: TreeNode[], depth: number, section?: string): View[] {
  const folds = new Map(partFolds(nodes).map((f, i) => [nodes[i]!, f]));
  return segments(nodes).map((seg) => {
    if (seg.kind === "tabs") return tabBar(view, seg.tabs, (n) => html`${itemNodes(r, view, el, n.children, depth + 1)}`);
    const n = seg.node;
    // Form markup is drawn by the core client, so a form inside a section
    // gets the core's inputs, buttons and autosave (core 6.5, 6.5.4). The
    // core draws the form's label; the stylesheet hides it in a wrapper
    // with class hyc-form-repeats-section.
    if (isPageForm(n)) {
      const form = view.tree([n]);
      return repeatsSectionLabel(n.markup!, section) ? html`<div class="hyc-form-repeats-section">${form}</div>` : form;
    }
    // Layout markup, such as a grid, arranges its children and is no part
    // of its own (vocabulary 16). The lens draws the children, so each
    // block keeps the lens's look and its own buttons.
    if (n.markup && isLayout(n.markup) && (n.markup.kind === T.grid || n.markup.kind === T.stack)) {
      const p = n.markup.kind === T.grid ? placeGrid(n.markup.props, n.children) : placeStack(n.markup.props, n.children);
      return html`<ul class="hy-blocks hy-placed ${p.class}" style=${styleMap(asStyle(p.vars))} data-hy-markup=${n.markup.id}>
        ${n.children.map((c, i) => html`<li class="hy-cell" style=${styleMap(asStyle(p.cells[i]?.vars ?? {}))}>${itemParts(r, view, el, [c], depth, section)}</li>`)}
      </ul>`;
    }
    if (n.markup) {
      const m = n.markup;
      // A part with a twisty draws its children only while it is open (vocabulary 2, `collapsed`).
      const pf = folds.get(n) ?? { foldable: false, collapsed: false };
      if (!pf.foldable) el.forget(m.id);
      const closed = pf.foldable && el.closed(m.id, pf.collapsed);
      const fold = pf.foldable ? { open: !closed, toggle: () => el.setClosed(m.id, pf.collapsed, !closed) } : undefined;
      return decorBox(
        decorations("markup", m.kind, m.decor),
        html`<section class="${depth === 0 ? "hy-item-section" : "hy-item-part"} hy-tone--${markupProps(m).tone} ${closed ? "hy-closed" : ""}" data-hy-section=${m.id}>
          ${markupHead(view, m, { shown: PageIndex.blocksIn(n).length, level: depth + 2, fold })}
          ${closed ? nothing : itemNodes(r, view, el, n.children, depth + 1, m.label)}
        </section>`,
      );
    }
    return n.block ? drawBlock(view, n.block) : nothing;
  });
}

/** The `halyard-components.item@1` lens over one tree: a header (the first record@1 or entry@1 after the lead), then sections of fields and text, then related items. */
function item(r: Renderers, view: ViewContext, root: TreeNode, el: ItemElement, bar?: Part): TemplateResult {
  const header = PageIndex.blocksIn(root)[0]!;
  const hp = blockProps(header);
  const rest = root.children.filter((n) => n.block?.id !== header.id);
  const headerActions = view.resolver.blockActions(header.id);
  const edit = editActionOf(headerActions);
  return html`<div class="hy-item">
    ${decorBox(
      decorations("block", header.type, header.decor),
      html`<header class="hy-item-header hy-tone--${hp.tone} ${view.selected === header.id ? "hy-selected" : ""} ${edit ? "hy-has-edit" : ""}" tabindex="0" data-hy-block=${header.id}
        @focus=${() => view.select(header.id)}>
        ${edit ? editCorner(view, edit, { subject: header.id }) : nothing}
        <div class="hy-item-eyebrow">
          <span class="hy-tone-dot" aria-hidden="true"></span>
          ${toneMark(hp.tone)}
          ${hp.key ? html`<span class="hy-key">${hp.key}</span>` : nothing}
        </div>
        ${repeatsTitle(nameOf(header), view.page.title) ? nothing : html`<h2 class="hy-item-title">${nameOf(header)}</h2>`}
        ${hp.fields.length
          ? html`<dl class="hy-fields hy-fields--inline">
              ${hp.fields.map(
                (f) => html`<div class="hy-field" data-field=${f.field || nothing}>
                  <dt>${f.label}</dt>
                  <dd>
                    ${fieldControls(view, fieldText(f), lookOf(hp, f.field), f.field ? view.resolver.fieldActions(header.id, f.field) : [], { subject: header.id, field: f.field }, f.label)}
                    ${(f.field ? problemsAbout(view.problems, header.id, f.field) : []).map((p) => html`<span class="hy-field-problem" role="alert">${p.detail || p.code}</span>`)}
                  </dd>
                </div>`,
              )}
            </dl>`
          : nothing}
        ${hp.markdown ? markdown(view, hp.markdown) : hp.text ? html`<p class="hy-text">${hp.text}</p>` : nothing}
        ${actionBar(view, headerActions.filter((a) => a !== edit), { subject: header.id })}
      </header>`,
    )}
    ${itemNodes(r, view, el, rest, 0, undefined, bar)}
    ${linkList(view, header.id, t("related"))}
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
      const { root, forms } = splitForms(view, body, () => false);
      const offer = navigateOf(view.page);
      // The reading aids sit inside the open tab: the tab bar comes first,
      // and the contents column starts under it.
      const draw = (el: ItemElement) => {
        el.nav.offer = offer;
        el.nav.root = root;
        return tabbedBody(view, root, (node) => {
          if (!el.nav.active) return item(r, view, node, el);
          // With changes, the stepper stands before the first of them.
          const inline = offer.changes && PageIndex.blocksIn(node).some((b) => b.type === T.diff);
          return navFrame(el.nav, item(r, view, node, el, inline ? navBar(el.nav) : undefined), inline);
        });
      };
      return lensFrame(view, T.item, html`${lead}${forms}<hyc-item .draw=${draw}></hyc-item>`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.item, page) },
  );
}
