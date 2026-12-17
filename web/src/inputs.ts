import { INPUT_LAYOUT, layoutInput } from "./layout-editor";
import { colorInput, type InputRenderer, type Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing } from "lit";
import { dateInput } from "./datefield";
import { INPUT_KEYS, keysInput } from "./keys";
import { registerMarkdownEditor } from "./mdeditor";
import { DROPDOWN_FROM, multiChoiceInput } from "./multichoice";
import { INPUT_ORDER, orderInput } from "./order";
import { INPUT_RADIO, radioInput } from "./radio";

/** The app input types of this vocabulary (vocabulary 18). */
export const INPUT_COLOR = "halyard-components.color";
export const INPUT_DATETIME = "halyard-components.datetime";
export { INPUT_KEYS, INPUT_ORDER, INPUT_RADIO };

const LOCAL = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$/;

/**
 * A `datetime-local` input for a wall-clock time `YYYY-MM-DDTHH:MM`. The
 * server converts it in the user's zone; the client does no zone
 * arithmetic. An initial value in another form stays text, so it is not
 * lost; the server's pattern and checks then apply.
 * Like a date, it is kept on Enter or leaving, never on each change.
 */
export const datetimeInput: InputRenderer = (c) =>
  c.props.value === "" || LOCAL.test(c.props.value)
    ? html`<input id=${c.id} type="datetime-local" step="60" ?required=${c.props.required} placeholder=${c.props.placeholder || nothing} .value=${c.value} />`
    : html`<input id=${c.id} type="text" ?required=${c.props.required} placeholder=${c.props.placeholder || nothing} .value=${c.value} />`;

/**
 * Registers the controls of the app input types (vocabulary 18), and the
 * controls that replace core ones (spec 6.5): the date field in the
 * shell's language, the multi-choice list and the Markdown editor.
 */
export function registerInputs(r: Renderers, opts: { multiChoiceListFrom?: number } = {}): void {
  r.input(INPUT_COLOR, colorInput);
  r.input(INPUT_DATETIME, datetimeInput);
  r.input(INPUT_KEYS, keysInput);
  r.input(INPUT_ORDER, orderInput);
  r.input(INPUT_LAYOUT, layoutInput);
  r.input(INPUT_RADIO, radioInput);
  r.input("date", dateInput);
  r.input("multichoice", multiChoiceInput(opts.multiChoiceListFrom ?? DROPDOWN_FROM));
  registerMarkdownEditor(r);
}
