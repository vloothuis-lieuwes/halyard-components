import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { t } from "./i18n";
import { decodeVerdictV1, T, type Mark } from "./vocab";

/** The app input type that shows every choice and takes one (vocabulary 18). */
export const INPUT_RADIO = "halyard-components.radio";

/** Reads a radio value (vocabulary 18): a choice value, or "" when the value is not one. */
export function parseRadio(value: string, choices: readonly string[]): string {
  const v = value.trim();
  return choices.includes(v) ? v : "";
}

/** The most entries of a verdict@1 a client reads (vocabulary 13). */
export const MAX_MARKS = 200;

/** Whether a choice is right or wrong (verdict@1). */
export type Verdict = Mark["mark"];

/**
 * The marks of the first verdict@1 in decor (vocabulary 8.3), by choice
 * value: of its first {@link MAX_MARKS} entries, the first per key whose key
 * is one of choices. decor is the decorations the client draws on the input.
 */
export function verdictMarks(decor: readonly { name: string; props: unknown }[], choices: readonly string[]): Map<string, Verdict> {
  const out = new Map<string, Verdict>();
  const d = decor.find((x) => x.name === T.verdict);
  if (!d) return out;
  const marks = decodeVerdictV1(d.props).value.marks.slice(0, MAX_MARKS);
  for (const m of marks) {
    if (!out.has(m.key) && choices.includes(m.key) && (m.mark === "correct" || m.mark === "incorrect")) out.set(m.key, m.mark);
  }
  return out;
}

/** The glyph and the hidden text of a choice marked by verdict@1, or nothing. */
function verdictView(v: Verdict | undefined): TemplateResult | typeof nothing {
  if (!v) return nothing;
  const glyph = v === "correct" ? "\u2713" : "\u2717";
  const text = t(v === "correct" ? "radioCorrect" : "radioIncorrect");
  return html`<span class="hyc-radio-verdict" aria-hidden="true">${glyph}</span><span class="hy-visually-hidden"> ${text}</span>`;
}

/**
 * The control of a `halyard-components.radio` input: every choice as a
 * native radio button in a row of its own, so all of them are in view.
 * Choosing sets the value. It keeps the input (core 6.5.4) on a click or
 * Space, and when focus leaves the group after arrow keys, as core does
 * for a `choice` changed with the list closed: an arrow key only moves.
 * A read-only input is a list with the chosen value marked. verdict@1 on
 * the input marks choices as right or wrong (vocabulary 8.3).
 */
export class RadioElement extends LitElement {
  static override properties = { control: { attribute: false } };

  control?: InputControl;
  /** An arrow key came before the next change: it only moves, so do not keep it yet. */
  private moving = false;
  /** A change not kept yet, such as by arrow keys. */
  private dirty = false;
  /** The value of that change. */
  private moved = "";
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
    this.dirty = this.moving;
    this.moved = value;
    this.moving = false;
    if (!this.dirty) c.keep();
  }

  private leave(e: FocusEvent): void {
    if (this.contains(e.relatedTarget as Node | null)) return;
    // The window lost focus, not the group: it has focus again when the user returns (core 6.5.4).
    if (!document.hasFocus()) return;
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
    const marks = verdictMarks(c.decor, choices.map((x) => x.value));
    if (c.readonly) {
      return html`<ul class="hyc-radio hyc-radio-readonly" id=${c.id} tabindex="-1" aria-labelledby=${c.labelId}>
        ${choices.map(
          (x) =>
            html`<li class=${x.value === current ? "hyc-radio-chosen" : ""} data-verdict=${marks.get(x.value) ?? nothing}>
              <span class="hyc-radio-dot" aria-hidden="true"></span><span class="hyc-radio-label">${x.label}</span>${x.value === current
                ? html`<span class="hy-visually-hidden"> ${t("radioChosen")}</span>`
                : nothing}${verdictView(marks.get(x.value))}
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
      @pointerdown=${() => (this.moving = false)}
      @keydown=${(e: KeyboardEvent) => {
        // An arrow only moves; Space, a click and assistive technology choose and keep.
        this.moving = e.key.startsWith("Arrow");
      }}
      @keyup=${(e: KeyboardEvent) => {
        // Space on the option arrow keys already chose fires no change: keep it now.
        const r = e.target as HTMLInputElement;
        if (e.key === " " && r.checked && this.dirty && this.control && !this.control.readonly) {
          this.dirty = false;
          this.control.keep();
        }
      }}
    >
      ${choices.map(
        (x) =>
          html`<label class="hyc-radio-option" data-verdict=${marks.get(x.value) ?? nothing}>
            <input
              type="radio"
              name=${c.id}
              .value=${x.value}
              .checked=${x.value === current}
              @change=${() => this.change(x.value)}
              @click=${() => {
                // A click on the chosen option fires no change. It keeps what arrow keys chose and
                // sends again what failed; a kept value is not sent twice. An arrow key also
                // clicks, before its change, but never on the chosen option.
                if (x.value === (this.dirty ? this.moved : current)) this.change(x.value);
              }}
            /><span class="hyc-radio-label">${x.label}</span>${verdictView(marks.get(x.value))}
          </label>`,
      )}
    </div>`;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("hyc-radio")) customElements.define("hyc-radio", RadioElement);

/** The control of a `halyard-components.radio` input (vocabulary 18). */
export const radioInput: InputRenderer = (c) => html`<hyc-radio .control=${c}></hyc-radio>`;
