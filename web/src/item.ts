import { nameOf, type Markup, type TreeNode } from "@sourcehaven/halyard";
import type { Renderers, View } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { claimedActions } from "./claims";
import { splitForms } from "./forms";
import { decorations } from "./decor";
import { markdown } from "./markdown";
import { drawBlock } from "./draw";
import { segments } from "./tabs";
import { tabBar, tabbedBody } from "./tabs-view";
import { actionBar, decorBox, fieldControls, lensFrame, linkList, markupHead } from "./ui";
import { PageIndex, problemsAbout, viewOf, type ViewContext } from "./view";
import { blockProps, CHECK_OK, checkLens, decodeItemV1, isPageForm, markupProps, T } from "./vocab";
import { fieldText } from "./format";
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

/** Draws the sections and parts of an item page; sibling tabs are one tab bar (vocabulary 11.5). */
function itemNodes(r: Renderers, view: ViewContext, nodes: TreeNode[], depth: number, section?: string): View[] {
  return segments(nodes).map((seg) => {
    if (seg.kind === "tabs") return tabBar(view, seg.tabs, (n) => html`${itemNodes(r, view, n.children, depth + 1)}`);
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
      return decorBox(
        decorations("markup", m.kind, m.decor),
        html`<section class="${depth === 0 ? "hy-item-section" : "hy-item-part"} hy-tone--${markupProps(m).tone}" data-hy-section=${m.id}>
          ${markupHead(view, m, { shown: PageIndex.blocksIn(n).length, level: depth + 2 })}
          ${itemNodes(r, view, n.children, depth + 1, m.label)}
        </section>`,
      );
    }
    return n.block ? drawBlock(view, n.block) : nothing;
  });
}

/** The `halyard-components.item@1` lens over one tree: a header (header@1 or entry@1), then sections of fields and text, then related items. */
function item(r: Renderers, view: ViewContext, root: TreeNode): TemplateResult {
  const header = PageIndex.blocksIn(root)[0]!;
  const hp = blockProps(header);
  const rest = root.children.filter((n) => n.block?.id !== header.id);
  return html`<div class="hy-item">
    ${decorBox(
      decorations("block", header.type, header.decor),
      html`<header class="hy-item-header hy-tone--${hp.tone} ${view.selected === header.id ? "hy-selected" : ""}" tabindex="0" data-hy-block=${header.id}
        @focus=${() => view.select(header.id)}>
        <div class="hy-item-eyebrow">
          <span class="hy-tone-dot" aria-hidden="true"></span>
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
                    ${fieldControls(view, fieldText(f), f.field ? hp.colors[f.field] : undefined, f.field ? view.resolver.fieldActions(header.id, f.field) : [], { subject: header.id, field: f.field }, f.label)}
                    ${(f.field ? problemsAbout(view.problems, header.id, f.field) : []).map((p) => html`<span class="hy-field-problem" role="alert">${p.detail || p.code}</span>`)}
                  </dd>
                </div>`,
              )}
            </dl>`
          : nothing}
        ${hp.markdown ? markdown(view, hp.markdown) : hp.text ? html`<p class="hy-text">${hp.text}</p>` : nothing}
        ${actionBar(view, view.resolver.blockActions(header.id), { subject: header.id })}
      </header>`,
    )}
    ${itemNodes(r, view, rest, 0)}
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
      const { root, forms } = splitForms(view, it.root, () => false);
      return lensFrame(view, T.item, html`${forms}${tabbedBody(view, root, (node) => item(r, view, node))}`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.item, page) },
  );
}
