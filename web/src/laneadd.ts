import type { Problem } from "@sourcehaven/halyard";
import { msg } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { defineOnce } from "./draw";
import { submitForm, type PageForm } from "./forms";
import { icon } from "./ui";
import type { ViewContext } from "./view";

/**
 * `<hyc-lane-add>`: a board's lane form (vocabulary 5.1). As a quick add it
 * is an input at the lane foot. As the add-column control (`column`) it is
 * a button that opens the input. Enter sends the text through the form's
 * submit action. A stored outcome clears the text and the input keeps
 * focus; a refusal keeps the text and shows the problems under it. While
 * the submit waits the input is read-only, not disabled, so it keeps focus.
 */
export class HycLaneAdd extends LitElement {
  static override properties = {
    view: { attribute: false },
    form: { attribute: false },
    column: { type: Boolean },
    text: { state: true },
    sending: { state: true },
    open: { state: true },
    problems: { state: true },
  };
  declare view: ViewContext | null;
  declare form: PageForm | null;
  declare column: boolean;
  declare text: string;
  declare sending: boolean;
  declare open: boolean;
  /** The problems of the last refused send. */
  declare problems: Problem[];

  constructor() {
    super();
    this.view = null;
    this.form = null;
    this.column = false;
    this.text = "";
    this.sending = false;
    this.open = false;
    this.problems = [];
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  /** Sends the text, unless it is blank or a send waits. */
  async send(): Promise<void> {
    const view = this.view;
    const f = this.form;
    const input = f?.fields[0];
    const text = this.text.trim();
    if (!view || !f || !input || !text || this.sending) return;
    this.sending = true;
    this.problems = [];
    try {
      const out = await submitForm(view, f, { [input.name]: text });
      if (out?.outcome === "stored") this.text = "";
      // A needs_input refusal opens its task instead (core 7.2).
      else if (out?.outcome === "refused") this.problems = (out.refused ?? []).filter((p) => p.code !== "needs_input");
    } finally {
      this.sending = false;
    }
  }

  private async start(): Promise<void> {
    this.open = true;
    await this.updateComplete;
    this.querySelector("input")?.focus();
  }

  /** Closes the add-column input; focus goes back to its button. */
  private async cancel(): Promise<void> {
    if (this.sending) return;
    this.open = false;
    this.text = "";
    this.problems = [];
    await this.updateComplete;
    this.querySelector("button")?.focus();
  }

  private key = (e: KeyboardEvent): void => {
    if (e.key === "Enter") {
      e.preventDefault();
      // An IME composition commits with Enter; that Enter is not a send.
      if (!e.isComposing) void this.send();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      if (this.column) void this.cancel();
      else this.text = "";
    }
  };

  protected override render(): TemplateResult | typeof nothing {
    const f = this.form;
    const a = f?.submit;
    const input = f?.fields[0];
    if (!this.view || !f || !a || !input) return nothing;
    const cls = `hy-lane-add${this.column ? " hy-lane-add--column" : ""}`;
    if (this.column && !this.open) {
      return html`<div class=${cls} data-action=${a.id}>
        <button type="button" class="hy-act hy-act--ghost hy-lane-add-button" @click=${() => void this.start()}>${icon("plus", 14)}${a.label}</button>
      </div>`;
    }
    const problems = this.problems;
    const err = `hy-lane-add-err-${f.id}`;
    return html`<div class=${cls} data-action=${a.id} aria-busy=${this.sending ? "true" : "false"}>
      <input type="text" autocomplete="off" .value=${live(this.text)} aria-label=${f.label || input.label} placeholder=${input.label}
        ?readonly=${this.sending} aria-invalid=${problems.length ? "true" : nothing} aria-describedby=${problems.length ? err : nothing}
        @input=${(e: Event) => (this.text = (e.target as HTMLInputElement).value)} @keydown=${this.key} />
      ${problems.length
        ? html`<div id=${err} class="hy-field-problem" role="alert">${problems.map((p) => html`<span>${p.detail || p.code}</span>`)}</div>`
        : nothing}
      ${this.column
        ? html`<button type="button" class="hy-act hy-act--ghost hy-act--small" ?disabled=${this.sending} @click=${() => void this.cancel()}>${msg("cancel")}</button>`
        : nothing}
    </div>`;
  }
}

defineOnce("hyc-lane-add", HycLaneAdd);

declare global {
  interface HTMLElementTagNameMap {
    "hyc-lane-add": HycLaneAdd;
  }
}
