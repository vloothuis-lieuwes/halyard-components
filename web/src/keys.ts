import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { t } from "./i18n";

/** The app input type for text with buttons that insert characters (vocabulary 18). */
export const INPUT_KEYS = "halyard-components.keys";

/** The most entries of a keys input a client reads (vocabulary 13). */
export const MAX_KEYS = 40;

/** The most code points of one entry of a keys input (vocabulary 13). */
export const MAX_KEY_LENGTH = 8;

/** White space, control and format characters, and half of a surrogate pair. */
const HIDDEN = /[\p{White_Space}\p{Cc}\p{Cf}\p{Cs}]/u;

/** The number of code points of s, as core counts `maxLength`. */
const codePoints = (s: string): number => [...s].length;

/**
 * The entries of a keys input that get a button (vocabulary 18): of the
 * first {@link MAX_KEYS} values, those of 1 to {@link MAX_KEY_LENGTH} code
 * points without white space, control or format characters.
 */
export function keyEntries(values: readonly string[]): string[] {
  return values.slice(0, MAX_KEYS).filter((v) => v !== "" && codePoints(v) <= MAX_KEY_LENGTH && !HIDDEN.test(v));
}

/**
 * Puts entry in the field at the caret, or in place of the selection, as
 * typing does: the field keeps focus and the form gets an `input` event,
 * which sets the draft. It never keeps or sends the value. It does nothing
 * when the text would get longer than max code points (0: no limit).
 */
function insert(field: HTMLInputElement, entry: string, max: number): void {
  // Read the caret first: focus can move it.
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  // A tap before the field had focus, or assistive technology that moved focus to the button.
  if (field.ownerDocument.activeElement !== field) {
    field.focus();
    field.setSelectionRange(start, end);
  }
  const next = field.value.slice(0, start) + entry + field.value.slice(end);
  if (max > 0 && codePoints(next) > max) return;
  field.setRangeText(entry, start, end);
  field.setSelectionRange(start + entry.length, start + entry.length);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * The buttons under the field. A press must not take focus from the field:
 * an autosave form keeps an input when focus leaves it (core 6.5.4), and a
 * phone would close its keyboard. Focus moves on `mousedown`. Preventing
 * `pointerdown` stops that event; `mousedown` is prevented as well, for a
 * browser that sends it anyway. Both leave `click`, which also comes from
 * assistive technology.
 *
 * The buttons are no tab stops (`tabindex="-1"`): up to 40 stops would
 * stand between this field and the next one, and a keyboard can type the
 * characters itself. They stay in the accessibility tree as a named group
 * of named buttons, so a screen reader, switch or voice control reaches them.
 */
function keyRow(c: InputControl, entries: readonly string[]): unknown {
  const press = (e: MouseEvent, entry: string): void => {
    const field = (e.currentTarget as Element).closest(".hyc-keys")?.querySelector("input");
    if (field) insert(field, entry, c.props.maxLength);
  };
  const stay = (e: Event): void => e.preventDefault();
  return html`<div class="hyc-keys-row" role="group" aria-label=${t("keysGroup", c.label)} @pointerdown=${stay} @mousedown=${stay}>
    ${entries.map(
      (x) => html`<button type="button" class="hyc-key" tabindex="-1" aria-label=${t("keysInsert", x)} @click=${(e: MouseEvent) => press(e, x)}>${x}</button>`,
    )}
  </div>`;
}

/**
 * The control of a `halyard-components.keys` input (vocabulary 18): the
 * one-line text field of core with a button per entry under it. Core draws
 * the label, help and problems, and handles Enter, Escape and leaving the
 * field as for `text`. A read-only input has no buttons.
 */
export const keysInput: InputRenderer = (c) => {
  const entries = c.readonly ? [] : keyEntries(c.props.choices.map((x) => x.value));
  return html`<div class="hyc-keys">
    <input id=${c.id} type="text" ?required=${c.props.required} ?readonly=${c.readonly}
      placeholder=${(!c.readonly && c.props.placeholder) || nothing} .value=${live(c.value)} />
    ${entries.length ? keyRow(c, entries) : nothing}
  </div>`;
};
