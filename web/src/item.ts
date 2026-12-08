import { nameOf, type Markup, type TreeNode } from "@sourcehaven/halyard";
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
import { PageIndex, problemsAbout, viewOf, type ViewContext } from "./view";
import { blockProps, CHECK_OK, checkLens, decodeItemV1, lookOf, isPageForm, markupProps, partFolds, T } from "./vocab";
import { fieldText } from "./format";
import { navigateOf } from "./navigate";
import { navFrame, NavState } from "./navigate-view";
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
function itemNodes(r: Renderers, view: ViewContext, el: ItemElement, nodes: TreeNode[], depth: number, section?: string): View[] {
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
function item(r: Renderers, view: ViewContext, root: TreeNode, el: ItemElement): TemplateResult {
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
          ${hp.badges.map((b) => html`<span class="hy-badge">${b}</span>`)}
        </div>
        <h2 class="hy-item-title">${nameOf(header)}</h2>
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
    ${itemNodes(r, view, el, rest, 0)}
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
      const draw = (el: ItemElement) => {
        const body = tabbedBody(view, root, (node) => item(r, view, node, el));
        el.nav.offer = offer;
        el.nav.root = root;
        return el.nav.active ? navFrame(el.nav, body) : body;
      };
      return lensFrame(view, T.item, html`${lead}${forms}<hyc-item .draw=${draw}></hyc-item>`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.item, page) },
  );
}
