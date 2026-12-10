import type { InputControl } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { t } from "./i18n";

/**
 * The control of a `multichoice` input as the proposed core change hands it
 * over: the chosen values as a list, and `set` taking a list. Until core
 * passes `values`, the element starts from the input's initial `values`.
 */
export type MultiControl = Omit<InputControl, "set" | "value"> & {
  values?: readonly string[];
  set(values: string[]): void;
};

/** The fewest choices drawn as a dropdown. Fewer stay a group of checkboxes, as in core. */
export const DROPDOWN_FROM = 5;

const CHEVRON = html`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

/**
 * A multi-choice input (core input type `multichoice`). Few choices draw as
 * checkboxes. More draw as a closed button that shows the chosen labels and
 * opens a group of checkboxes under it (WAI-ARIA APG disclosure pattern).
 * It sets the chosen values in choice order, as core does; the form keeps a
 * toggle at once through the checkbox's change event (spec 6.5.4).
 */
export class MultiChoiceElement extends LitElement {
  static override properties = { control: { attribute: false }, open: { state: true }, chosen: { state: true } };

  control?: MultiControl;
  /** The fewest choices drawn as a dropdown. */
  dropdownFrom = DROPDOWN_FROM;
  /** Whether the list is open. */
  open = false;
  /** The chosen values, in choice order. */
  chosen: string[] = [];
  private known: readonly string[] | undefined;

  /** The chosen values, for the form's live query. */
  get value(): string[] {
    return this.chosen;
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Drawn again later, it starts closed, with no listener to restore.
    this.open = false;
    document.removeEventListener("pointerdown", this.onOutside, true);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("control")) return;
    const v = this.control?.values ?? (this.hasUpdated ? undefined : this.control?.props.values);
    // A list other than the one this control set, such as after Escape dropped the draft, replaces it.
    if (v && !same(v, this.known)) {
      this.known = v;
      this.chosen = this.inOrder(v);
    }
  }

  /** The values in choice order; a value that is no longer a choice stays, after them, so a toggle does not drop it. */
  private inOrder(v: readonly string[]): string[] {
    const all = (this.control?.props.choices ?? []).map((c) => c.value);
    return [...all.filter((x) => v.includes(x)), ...v.filter((x) => !all.includes(x))];
  }

  private toggle(value: string, on: boolean): void {
    this.chosen = this.inOrder([...this.chosen.filter((x) => x !== value), ...(on ? [value] : [])]);
    this.known = this.chosen;
    this.control?.set([...this.chosen]);
    // For forms that apply at once: the core form reacts to the input event.
    this.dispatchEvent(new Event("input", { bubbles: true }));
  }

  private onBox = (e: Event): void => {
    // The checkbox's own input event carries one choice value, not the list.
    e.stopPropagation();
    const box = e.target as HTMLInputElement;
    this.toggle(box.value, box.checked);
  };

  private onOutside = (e: Event): void => {
    if (!e.composedPath().includes(this)) this.close(false);
  };

  private boxes(): HTMLInputElement[] {
    return [...this.querySelectorAll<HTMLInputElement>(".hyc-multi-panel input[type=checkbox]")];
  }

  private show(focusFirst: boolean): void {
    if (!this.open) {
      this.open = true;
      document.addEventListener("pointerdown", this.onOutside, true);
    }
    if (focusFirst) void this.updateComplete.then(() => this.boxes()[0]?.focus());
  }

  private close(focusTrigger: boolean): void {
    if (!this.open) return;
    if (focusTrigger) this.querySelector<HTMLElement>(".hyc-multi-trigger")?.focus();
    this.open = false;
    document.removeEventListener("pointerdown", this.onOutside, true);
  }

  private onTriggerKey = (e: KeyboardEvent): void => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      this.show(true);
    } else if (e.key === "Escape" && this.open) {
      e.preventDefault();
      this.close(false);
    }
  };

  private onPanelKey = (e: KeyboardEvent): void => {
    const boxes = this.boxes();
    const i = boxes.indexOf(document.activeElement as HTMLInputElement);
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? boxes.length - 1 : null;
    if (to !== null) {
      e.preventDefault();
      boxes[Math.max(0, Math.min(boxes.length - 1, to))]?.focus();
    } else if (e.key === "Escape") {
      // Prevented, so the form does not also drop the draft.
      e.preventDefault();
      this.close(true);
    } else if (e.key === "Enter") {
      // Enter closes the list; it does not run the form's action from inside it.
      e.preventDefault();
      this.close(true);
    }
  };

  private onLeave = (e: FocusEvent): void => {
    const to = e.relatedTarget as Node | null;
    if (this.open && to !== null && !this.contains(to)) this.close(false);
  };

  private box(c: { value: string; label: string }): TemplateResult {
    return html`<label class="hy-check"><input type="checkbox" .value=${c.value} .checked=${live(this.chosen.includes(c.value))}
      @input=${this.onBox} />${c.label}</label>`;
  }

  protected override render(): TemplateResult {
    const c = this.control;
    if (!c) return html``;
    const choices = c.props.choices;
    if (choices.length < this.dropdownFrom) {
      return html`<div class="hy-choices" id=${c.id} tabindex="-1" role="group" aria-labelledby=${c.labelId}>${choices.map((x) => this.box(x))}</div>`;
    }
    const labels = choices.filter((x) => this.chosen.includes(x.value)).map((x) => x.label);
    const panel = `${c.id}-list`;
    const shown = `${c.id}-chosen`;
    return html`<div class="hyc-multi" @focusout=${this.onLeave}>
      <button type="button" id=${c.id} class="hyc-multi-trigger" aria-expanded=${this.open ? "true" : "false"} aria-controls=${panel}
        aria-labelledby=${`${c.labelId} ${shown}`} @click=${() => (this.open ? this.close(false) : this.show(false))} @keydown=${this.onTriggerKey}>
        <span id=${shown} class=${labels.length ? "hyc-multi-value" : "hyc-multi-value hyc-multi-empty"}>${labels.length ? labels.join(", ") : t("chooseSome")}</span>${CHEVRON}
      </button>
      ${this.open
        ? html`<div class="hyc-multi-panel" id=${panel} role="group" aria-labelledby=${c.labelId} @keydown=${this.onPanelKey}>${choices.map((x) => this.box(x))}</div>`
        : nothing}
    </div>`;
  }
}

function same(a: readonly string[], b: readonly string[] | undefined): boolean {
  return !!b && a.length === b.length && a.every((x, i) => x === b[i]);
}

if (!customElements.get("hyc-multi-choice")) customElements.define("hyc-multi-choice", MultiChoiceElement);

/** The control of a `multichoice` input, once core lets an app replace it. */
export const multiChoiceInput = (c: MultiControl): TemplateResult => html`<hyc-multi-choice .control=${c}></hyc-multi-choice>`;
