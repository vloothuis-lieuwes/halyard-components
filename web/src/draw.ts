import { type Block } from "@sourcehaven/halyard";
import type { View } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing } from "lit";
import { decorations } from "./decor";
import { blockCard, CARD_TYPES, decorBox, unsupportedBlock, type CardOptions } from "./ui";
import type { Part, ViewContext } from "./view";
import { blockProps, leadOf, withoutLead } from "./vocab";
import type { TreeNode } from "@sourcehaven/halyard";
import { t } from "./i18n";

/**
 * Draws a block as a lens places it: with the view registered for its
 * type, inside its decorations, without the list row. A card-family block
 * with opts draws as a card with those options, such as actions behind a
 * menu on a board.
 */
export function drawBlock(view: ViewContext, b: Block, opts?: CardOptions): View {
  if (opts && CARD_TYPES.has(b.type)) {
    const card = blockProps(b).known ? blockCard(view, b, opts) : unsupportedBlock(view, b);
    return decorBox(decorations("block", b.type, b.decor), card);
  }
  return view.host.block(b);
}

/** Defines a custom element once, so modules can load twice without an error. */
export function defineOnce(name: string, ctor: CustomElementConstructor): void {
  if (typeof customElements !== "undefined" && !customElements.get(name)) customElements.define(name, ctor);
}

/**
 * A light-DOM element that keeps renderer state across redraws. The web
 * client redraws the whole screen on every change and makes a new host
 * each time, so state such as a drag or the open tab lives in an element
 * that Lit keeps in place. `draw` is set on every redraw; the element
 * draws it with itself as the state. Subclasses add the state fields.
 */
export class StateElement extends LitElement {
  private fn: ((el: never) => Part) | null = null;

  /** The view of the element, given the element itself. */
  set draw(fn: (el: never) => Part) {
    this.fn = fn;
    this.requestUpdate();
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The element only holds state; its content lays out as if it were not there.
    this.style.display = "contents";
  }

  protected override render(): Part {
    if (!this.fn) return nothing;
    // The element draws outside the client's own guard around lenses, so it catches here.
    try {
      return this.fn(this as never);
    } catch (e) {
      console.warn(`halyard-components: ${this.localName} failed: ${e instanceof Error ? e.name : typeof e}`);
      return html`<p class="hy-invalid" role="alert">${t("cannotShowPart")}</p>`;
    }
  }
}

/**
 * Splits root into its lead (vocabulary 15), drawn above the lens body, and
 * the rest, which the lens draws.
 */
export function splitLead(view: ViewContext, root: TreeNode): { root: TreeNode; lead: unknown } {
  const lead = leadOf(root);
  if (!lead.length) return { root, lead: nothing };
  return { root: withoutLead(root, lead), lead: html`<div class="hy-lens-lead">${lead.map((n) => drawBlock(view, n.block!))}</div>` };
}
