import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { t } from "./i18n";

/** The app input type that puts choices in an order (vocabulary 18). */
export const INPUT_ORDER = "halyard-components.order";

/**
 * Reads an order value (vocabulary 18): choice values joined by ",", spaces
 * around each ignored. A value that is not a choice, or that comes again, is
 * left out, so the control only ever shows choices, each once.
 */
export function parseOrder(value: string, choices: readonly string[]): string[] {
  const known = new Set(choices);
  const out: string[] = [];
  for (const part of value.split(",")) {
    const v = part.trim();
    if (v !== "" && known.has(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * The control of a `halyard-components.order` input: the placed choices as
 * a numbered list, and the choices still to place as buttons. A click on a
 * choice to place adds it at the end; a click on a placed one takes it
 * back. Every change sets the value and keeps the input, as a pick does
 * (core 6.5.4). Focus stays on the same list where it can, so a keyboard
 * user can place the choices one after another.
 */
export class OrderElement extends LitElement {
  static override properties = { control: { attribute: false }, placed: { state: true } };

  control?: InputControl;
  /** The placed choice values, in order. */
  placed: string[] = [];
  /** The value this control last set or read. */
  private current: string | undefined;
  /** Where focus goes after the next update. */
  private refocus: { list: "pool" | "placed"; at: number } | null = null;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("control")) return;
    const v = this.control?.value ?? "";
    // A value other than the one this control set, such as after a save or
    // after Escape dropped the draft, replaces the order.
    if (v !== this.current) {
      this.current = v;
      this.placed = parseOrder(v, this.values());
    }
  }

  protected override updated(): void {
    const f = this.refocus;
    if (!f) return;
    this.refocus = null;
    const pool = [...this.querySelectorAll<HTMLButtonElement>(".hyc-order-pool button")];
    const placed = [...this.querySelectorAll<HTMLButtonElement>(".hyc-order-placed button")];
    const first = f.list === "pool" ? pool : placed;
    const other = f.list === "pool" ? placed : pool;
    const to = first[Math.min(f.at, first.length - 1)] ?? other[other.length - 1];
    to?.focus();
  }

  private values(): string[] {
    return (this.control?.props.choices ?? []).map((c) => c.value);
  }

  private change(next: string[], refocus: { list: "pool" | "placed"; at: number }): void {
    const c = this.control;
    if (!c || c.props.readonly) return;
    this.placed = next;
    this.current = next.join(",");
    this.refocus = refocus;
    c.set(this.current);
    c.keep();
  }

  private add(value: string, at: number): void {
    if (!this.placed.includes(value)) this.change([...this.placed, value], { list: "pool", at });
  }

  private takeBack(value: string, at: number): void {
    this.change(
      this.placed.filter((x) => x !== value),
      { list: "placed", at },
    );
  }

  protected override render(): TemplateResult {
    const c = this.control;
    if (!c) return html``;
    const readonly = c.props.readonly;
    const label = new Map(c.props.choices.map((x) => [x.value, x.label]));
    const pool = c.props.choices.filter((x) => !this.placed.includes(x.value));
    const placedId = `${c.id}-placed`;
    const poolId = `${c.id}-pool`;
    return html`<div class="hyc-order" id=${c.id} tabindex="-1" role="group" aria-labelledby=${c.labelId}>
      <span class="hyc-order-head" id=${placedId}>${t("orderPlaced")}</span>
      ${this.placed.length
        ? html`<ol class="hyc-order-placed" aria-labelledby=${placedId}>
            ${this.placed.map((v, i) => {
              const text = label.get(v) ?? v;
              const body = html`<span class="hyc-order-n" aria-hidden="true">${i + 1}</span><span class="hyc-order-label">${text}</span>`;
              return html`<li>${readonly
                ? html`<span class="hyc-order-item">${body}</span>`
                : html`<button type="button" class="hyc-order-item" aria-label=${t("orderRemove", text, i + 1)} @click=${() => this.takeBack(v, i)}>${body}</button>`}</li>`;
            })}
          </ol>`
        : html`<p class="hyc-order-empty">${t("orderNone")}</p>`}
      ${readonly
        ? nothing
        : html`<span class="hyc-order-head" id=${poolId}>${t("orderPool")}</span>
            <div class="hyc-order-pool" role="group" aria-labelledby=${poolId}>
              ${pool.length
                ? pool.map(
                    (x, i) =>
                      html`<button type="button" class="hyc-order-choice" aria-label=${t("orderAdd", x.label)} @click=${() => this.add(x.value, i)}>${x.label}</button>`,
                  )
                : html`<p class="hyc-order-empty">${t("orderAll")}</p>`}
            </div>`}
    </div>`;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("hyc-order")) customElements.define("hyc-order", OrderElement);

/** The control of a `halyard-components.order` input (vocabulary 18). */
export const orderInput: InputRenderer = (c) => html`<hyc-order .control=${c}></hyc-order>`;
