import { canonical, type Block } from "@sourcehaven/halyard";
import type { View } from "@sourcehaven/halyard/lit";
import { LitElement, nothing } from "lit";
import { decorations } from "./decor";
import { blockCard, decorBox, unsupportedBlock, type CardOptions } from "./ui";
import type { Part, ViewContext } from "./view";
import { blockProps, T } from "./vocab";

/** The types drawn as cards. */
const CARDS: ReadonlySet<string> = new Set([T.entry, T.card, T.bar, T.row, T.header, T.text]);

/**
 * Draws a block as a lens places it: with the view registered for its
 * type, inside its decorations, without the list row. A card-family block
 * with opts draws as a card with those options, such as actions behind a
 * menu on a board.
 */
export function drawBlock(view: ViewContext, b: Block, opts?: CardOptions): View {
  if (opts && CARDS.has(canonical(b.type))) {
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
 * The core client draws a new renderer host on every redraw, so state that
 * must survive a redraw lives in an element. A state element holds it and
 * draws through `draw`, which the lens sets on every redraw.
 */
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
    return this.fn ? this.fn(this as never) : nothing;
  }
}
