import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { t } from "./i18n";

/** The app input type that shows every choice and takes one (vocabulary 18). */
export const INPUT_RADIO = "halyard-components.radio";

/** Reads a radio value (vocabulary 18): a choice value, or "" when the value is not one. */
export function parseRadio(value: string, choices: readonly string[]): string {
  const v = value.trim();
  return choices.includes(v) ? v : "";
}

/**
 * The control of a `halyard-components.radio` input: every choice as a
 * native radio button in a row of its own, so all of them are in view.
 * Choosing sets the value. It keeps the input (core 6.5.4) on a click or
 * Space, and when focus leaves the group after arrow keys, as core does
 * for a `choice` changed with the list closed: an arrow key only moves.
 * A read-only input is a list with the chosen value marked.
 */
export class RadioElement extends LitElement {
  static override properties = { control: { attribute: false } };

  control?: InputControl;
  /** A pointer press or Space came before the next change: keep it at once. */
  private keepNext = false;
  /** A change not kept yet, such as by arrow keys. */
  private dirty = false;
  /** Focus was in the group before the last update. */
  private hadFocus = false;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override updated(): void {
    // A re-render can drop the focused option, such as one the server left
    // out after a save. Put focus back in the group, not on the page.
    if (!this.hadFocus || this.contains(document.activeElement)) return;
    const group = this.querySelector<HTMLElement>(".hyc-radio");
    const to = this.querySelector<HTMLInputElement>("input:checked") ?? this.querySelector<HTMLInputElement>("input") ?? group;
    to?.focus();
  }

  private change(value: string): void {
    const c = this.control;
    if (!c || c.readonly) return;
    c.set(value);
    if (this.keepNext) {
      this.keepNext = false;
      this.dirty = false;
      c.keep();
    } else this.dirty = true;
  }

  private leave(e: FocusEvent): void {
    if (this.contains(e.relatedTarget as Node | null)) return;
    this.hadFocus = false;
    if (this.dirty && this.control && !this.control.readonly) {
      this.dirty = false;
      this.control.keep();
    }
  }

  protected override render(): TemplateResult {
    const c = this.control;
    if (!c) return html``;
    const choices = c.props.choices ?? [];
    const current = parseRadio(c.value, choices.map((x) => x.value));
    if (c.readonly) {
      return html`<ul class="hyc-radio hyc-radio-readonly" id=${c.id} tabindex="-1" aria-labelledby=${c.labelId}>
        ${choices.map(
          (x) =>
            html`<li class=${x.value === current ? "hyc-radio-chosen" : ""}>
              <span class="hyc-radio-dot" aria-hidden="true"></span><span class="hyc-radio-label">${x.label}</span>${x.value === current
                ? html`<span class="hy-visually-hidden"> ${t("radioChosen")}</span>`
                : nothing}
            </li>`,
        )}
      </ul>`;
    }
    return html`<div
      class="hyc-radio"
      id=${c.id}
      tabindex="-1"
      role="radiogroup"
      aria-labelledby=${c.labelId}
      aria-required=${c.props.required ? "true" : "false"}
      @focusin=${() => (this.hadFocus = true)}
      @focusout=${(e: FocusEvent) => this.leave(e)}
      @pointerdown=${() => (this.keepNext = true)}
      @keydown=${(e: KeyboardEvent) => {
        // Space chooses and keeps; any other key, such as an arrow, only moves.
        this.keepNext = e.key === " ";
      }}
      @keyup=${(e: KeyboardEvent) => {
        // Space on the option arrow keys already chose fires no change: keep it now.
        const r = e.target as HTMLInputElement;
        if (e.key === " " && r.checked && this.dirty && this.control && !this.control.readonly) {
          this.keepNext = false;
          this.dirty = false;
          this.control.keep();
        }
      }}
    >
      ${choices.map(
        (x) =>
          html`<label class="hyc-radio-option">
            <input
              type="radio"
              name=${c.id}
              .value=${x.value}
              .checked=${x.value === current}
              @change=${() => this.change(x.value)}
            /><span class="hyc-radio-label">${x.label}</span>
          </label>`,
      )}
    </div>`;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("hyc-radio")) customElements.define("hyc-radio", RadioElement);

/** The control of a `halyard-components.radio` input (vocabulary 18). */
export const radioInput: InputRenderer = (c) => html`<hyc-radio .control=${c}></hyc-radio>`;
