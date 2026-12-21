import { baseline, type Action } from "@sourcehaven/halyard";
import { checkInputs, msg } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { defineOnce } from "./draw";
import { icon } from "./ui";
import type { ViewContext } from "./view";
import type { Edit } from "./vocab";
import type { DateControl } from "./datefield";
import "./datefield";

let cellIds = 0;

/** Milliseconds a change waits before its cell says it is being saved (core 6.5.4). */
export const SLOW_SAVE_MS = 2000;

/** A direction to move between inline edits. */
export type CellMove = "up" | "down" | "left" | "right";

/**
 * `<hyc-cell-edit>`: a table cell drawn as an input for an inline edit
 * (vocabulary 5.2). It keeps a draft until the user keeps it (core 6.5.4):
 * Enter or leaving for text, number and date, a pick for a choice, a toggle
 * for a boolean. A keep sends the field action with `values.value` when the
 * value differs from the cell's effective value. Escape drops the draft.
 * The cell shows a change that takes long or failed, and the problems of a
 * refusal. Arrow keys move to the next inline edit of the table.
 */
export class HycCellEdit extends LitElement {
  static override properties = {
    view: { attribute: false },
    action: { attribute: false },
    edit: { attribute: false },
    subject: { attribute: false },
    field: { attribute: false },
    start: { attribute: false },
    label: { attribute: false },
    draft: { state: true },
    status: { state: true },
    slow: { state: true },
    problems: { state: true },
  };
  declare view: ViewContext | null;
  declare action: Action | null;
  declare edit: Edit | null;
  /** The block id. */
  declare subject: string;
  declare field: string;
  /** The value on the confirmed page (vocabulary 5.2). */
  declare start: string;
  /** The accessible name: the row label and the column label. */
  declare label: string;
  /** What the user typed and did not keep yet, or null. */
  declare draft: string | null;
  declare status: "" | "saving" | "failed";
  /** The waiting change takes long. */
  declare slow: boolean;
  /** The problems of the last refusal or of a failed hint. */
  declare problems: string[];
  /** The value of the change that waits for its outcome, or null. */
  private pending: string | null = null;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  /** The id base of this cell's elements; action, subject and field ids may hold any characters. */
  private readonly uid = `hy-cell-${++cellIds}`;

  constructor() {
    super();
    this.view = null;
    this.action = null;
    this.edit = null;
    this.subject = "";
    this.field = "";
    this.start = "";
    this.label = "";
    this.draft = null;
    this.status = "";
    this.slow = false;
    this.problems = [];
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.slowTimer);
  }

  /** The value the cell shows: the draft, else the pending change, else the confirmed value. */
  get shown(): string {
    return this.draft ?? this.effective;
  }

  /** The value of the last pending change, else the confirmed value (core 6.5.4). */
  get effective(): string {
    return this.pending ?? this.start;
  }

  /** Focuses the cell's control and selects its text. */
  focusInput(): void {
    const c = this.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
    c?.focus();
    if (c instanceof HTMLInputElement && c.type === "text") c.select();
  }

  private setDraft(v: string): void {
    this.draft = v;
    this.problems = [];
    if (this.status === "failed") this.status = "";
  }

  /** Keeps the draft: sends it when it differs from the effective value. */
  async keep(): Promise<void> {
    const view = this.view;
    const a = this.action;
    const e = this.edit;
    if (this.draft === null || !view || !a || !e) return;
    let v = this.draft;
    if (e.input === "number") v = v.trim();
    // The same value is on its way already, such as a keep on Enter and then on leaving.
    if (v === this.pending) return;
    if (v === this.effective) {
      this.draft = null;
      return;
    }
    if (e.input === "number" || e.input === "date") {
      const props = baseline.decodeInputV1({ name: "value", input: e.input, min: e.min, max: e.max, step: e.step }).value;
      const errors = checkInputs([{ block: { id: "value", type: "halyard.input@1" }, props }], () => v);
      const err = errors["value"];
      if (err) {
        this.problems = [err];
        return;
      }
    }
    this.pending = v;
    this.status = "saving";
    this.problems = [];
    clearTimeout(this.slowTimer);
    this.slow = false;
    this.slowTimer = setTimeout(() => (this.slow = true), SLOW_SAVE_MS);
    const out = await view.submit(a, { subject: this.subject, field: this.field, values: { value: v } });
    // A newer change of this cell still waits.
    if (out?.outcome === "stored" && this.pending !== null && this.pending !== v) return;
    if (this.pending === v) this.pending = null;
    clearTimeout(this.slowTimer);
    this.slow = false;
    if (!out) {
      this.status = "failed";
      return;
    }
    if (out.outcome === "stored") {
      if (this.draft === v) this.draft = null;
      this.status = "";
      return;
    }
    const refused = out.refused ?? [];
    // A needs_input refusal opens its task instead (core 7.2).
    if (refused.some((p) => p.code === "needs_input")) {
      this.status = "";
      return;
    }
    // A stale value drops the draft; the page brings the newer value (core 6.5.4).
    if (refused.some((p) => p.code === "stale")) this.draft = null;
    this.status = "failed";
    this.problems = refused.filter((p) => !p.subject || p.subject === this.subject).map((p) => p.detail || p.code);
  }

  /** Keeps the draft, then moves to the next inline edit in dir. */
  private move(dir: CellMove): void {
    void this.keep();
    const next = nextCell(this, dir);
    if (next) next.focusInput();
  }

  private key = (e: KeyboardEvent): void => {
    // A key the date field used, such as Alt+ArrowDown or Escape on typed text, and keys in its calendar or on its button, are not moves.
    if (e.defaultPrevented) return;
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    // On the date field's button, Escape and up and down still work as in the field.
    const onButton = el instanceof HTMLElement && el.classList.contains("hyc-date-button") && ["Escape", "ArrowUp", "ArrowDown"].includes(e.key);
    if (this.edit?.input === "date" && !onButton && !(el instanceof HTMLInputElement && el.classList.contains("hyc-date-text"))) return;
    const text = el instanceof HTMLInputElement && el.type === "text";
    const atStart = !text || (el.selectionStart === 0 && el.selectionEnd === 0);
    const atEnd = !text || (el.selectionStart === el.value.length && el.selectionEnd === el.value.length);
    let dir: CellMove | null = null;
    switch (e.key) {
      case "Enter":
        // An input method commits with Enter; that Enter keeps nothing (core 6.5.4).
        if (e.isComposing) return;
        dir = e.shiftKey ? "up" : "down";
        break;
      case "Escape":
        if (this.draft === null) return;
        e.preventDefault();
        e.stopPropagation();
        this.draft = null;
        this.problems = [];
        return;
      case "ArrowUp":
        dir = "up";
        break;
      case "ArrowDown":
        dir = "down";
        break;
      case "ArrowLeft":
        if (atStart) dir = "left";
        break;
      case "ArrowRight":
        if (atEnd) dir = "right";
        break;
    }
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    this.move(dir);
  };

  private status_(): TemplateResult | typeof nothing {
    switch (this.status) {
      case "saving":
        return !this.slow ? nothing : html`<span class="hy-cell-status" data-status="saving" title=${msg("saving")}>${icon("loading", 12)}<span class="hy-visually-hidden">${msg("saving")}</span></span>`;
      case "failed":
        return html`<span class="hy-cell-status" data-status="failed" title=${msg("notSaved")}>${icon("alert", 12)}<span class="hy-visually-hidden">${msg("notSaved")}</span></span>`;
    }
    return nothing;
  }

  private control(e: Edit, err: string): TemplateResult {
    const invalid = this.problems.length ? "true" : nothing;
    const described = this.problems.length ? err : nothing;
    const stop = (ev: Event): void => ev.stopPropagation();
    const focus = (): void => this.view?.select(this.subject);
    switch (e.input) {
      case "boolean": {
        const on = this.shown === "true";
        return html`<input type="checkbox" class="hy-cell-input" .checked=${live(on)} aria-label=${this.label} aria-invalid=${invalid} aria-describedby=${described}
          @click=${stop} @focus=${focus} @keydown=${this.key}
          @change=${(ev: Event) => {
            this.setDraft((ev.target as HTMLInputElement).checked ? "true" : "false");
            void this.keep();
          }} />`;
      }
      case "choice": {
        const v = this.shown;
        const known = e.choices.some((c) => c.value === v);
        return html`<select class="hy-cell-input" aria-label=${this.label} aria-invalid=${invalid} aria-describedby=${described}
          @click=${stop} @focus=${focus} @keydown=${this.key}
          @change=${(ev: Event) => {
            this.setDraft((ev.target as HTMLSelectElement).value);
            void this.keep();
          }}>
          ${known ? nothing : html`<option value="" .selected=${true} disabled>${v}</option>`}
          ${e.choices.map((c) => html`<option value=${c.value} .selected=${live(c.value === v)}>${c.label || c.value}</option>`)}
        </select>`;
      }
      case "date": {
        const c: DateControl = {
          id: `${this.uid}-input`,
          value: this.shown,
          label: this.label,
          invalid: this.problems.length > 0,
          describedBy: this.problems.length ? err : undefined,
          set: (v) => this.setDraft(v),
          keep: () => void this.keep(),
        };
        // Clicks and focus anywhere in the field, its button and calendar included, stay in the cell and select the row.
        return html`<hyc-date-field .control=${c} @click=${stop} @focusin=${focus} @keydown=${this.key}
          @focusout=${(ev: FocusEvent) => {
            const to = ev.relatedTarget as Node | null;
            if (!to || !(ev.currentTarget as Node).contains(to)) void this.keep();
          }}></hyc-date-field>`;
      }
      default:
        return html`<input type="text" inputmode=${e.input === "number" ? "decimal" : nothing} class="hy-cell-input" autocomplete="off"
          .value=${live(this.shown)} aria-label=${this.label} aria-invalid=${invalid} aria-describedby=${described}
          @click=${stop} @focus=${focus} @keydown=${this.key}
          @input=${(ev: Event) => this.setDraft((ev.target as HTMLInputElement).value)}
          @blur=${() => void this.keep()} />`;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const e = this.edit;
    if (!this.view || !this.action || !e) return nothing;
    const err = `${this.uid}-err`;
    return html`<span class="hy-cell-edit hy-cell-edit--${e.input}" data-action=${this.action.id} data-draft=${this.draft !== null ? "true" : nothing}
      aria-busy=${this.status === "saving" ? "true" : "false"}>
      ${this.control(e, err)}${this.status_()}
    </span>
    ${this.problems.length
      ? html`<span id=${err} class="hy-field-problem" role="alert">${this.problems.map((p) => html`<span>${p}</span>`)}</span>`
      : nothing}`;
  }
}

defineOnce("hyc-cell-edit", HycCellEdit);

/**
 * The inline edit to move to from cell in dir, or null: up and down the
 * nearest row above or below with an inline edit in the same column, left
 * and right the previous or next inline edit of the row. Cells carry
 * `data-row` and `data-col`; ids are never put in a selector.
 */
export function nextCell(cell: HycCellEdit, dir: CellMove): HycCellEdit | null {
  const scope = cell.closest("tbody") ?? cell.closest("table");
  if (!scope) return null;
  const all = [...scope.querySelectorAll<HycCellEdit>("hyc-cell-edit")];
  const pos = (c: Element): [number, number] => [Number(c.getAttribute("data-row")), Number(c.getAttribute("data-col"))];
  const [r, c] = pos(cell);
  let best: HycCellEdit | null = null;
  let bestKey = Infinity;
  for (const x of all) {
    if (x === cell || x.closest("td[hidden]")) continue;
    const [xr, xc] = pos(x);
    let k = Infinity;
    if (dir === "up" && xc === c && xr < r) k = r - xr;
    else if (dir === "down" && xc === c && xr > r) k = xr - r;
    else if (dir === "left" && xr === r && xc < c) k = c - xc;
    else if (dir === "right" && xr === r && xc > c) k = xc - c;
    if (k < bestKey) {
      bestKey = k;
      best = x;
    }
  }
  return best;
}

declare global {
  interface HTMLElementTagNameMap {
    "hyc-cell-edit": HycCellEdit;
  }
}
