import type { Action, Input, Page } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { isToolbarForm, type SortInput } from "./claims";
import { defineOnce, StateElement } from "./draw";
import { initialValue } from "./lensparts";
import { icon } from "./ui";
import type { ViewContext } from "./view";

/** How long the search box waits after the last key before it opens the query. */
const SEARCH_DEBOUNCE_MS = 300;

/** The state of the toolbar: which popover is open and the search text being typed. */
export class FiltersElement extends StateElement {
  /** "" when closed, "+" for the property list, else `<action>\n<input>`. */
  open = "";
  typing: Record<string, string> = {};
  timer: ReturnType<typeof setTimeout> | undefined;

  setOpen(v: string): void {
    this.open = this.open === v ? "" : v;
    this.requestUpdate();
  }

  /** A press outside the toolbar closes the open popover. */
  private readonly outside = (e: Event): void => {
    if (this.open && !this.contains(e.target as Node)) this.setOpen("");
  };

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("pointerdown", this.outside);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("pointerdown", this.outside);
    clearTimeout(this.timer);
  }
}
defineOnce("hyc-filters", FiltersElement);

/** Reports whether a filter input has a value. */
function isSet(i: Input): boolean {
  const v = initialValue(i);
  return Array.isArray(v) ? v.length > 0 : i.type === "boolean" ? v === true : v !== "" && v !== undefined;
}

/** The labels of an input's value, for its chip. */
function valueText(i: Input): string {
  const v = initialValue(i);
  const label = (s: string): string => i.choices?.find((c) => c.value === s)?.label ?? s;
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (i.type === "boolean") return "";
  return label(String(v));
}

/**
 * Draws the page's query forms as a compact toolbar: a search box for each
 * text input, a sort menu, and "+ Filter", which lists the other inputs and
 * opens a popover per input. A set filter shows as a chip that reopens its
 * popover or clears it. Every change opens the form's query path in place.
 */
function toolbar(view: ViewContext, page: Page, sorter: SortInput | null, el: FiltersElement): TemplateResult | typeof nothing {
  const forms = (page.actions ?? []).filter(isToolbarForm);
  if (forms.length === 0) return nothing;
  const apply = (a: Action, values: Record<string, unknown>): void => {
    const q = view.resolver.query(a, page.subject ?? "", "", values);
    if (q.ok) view.open(q.path, "replace");
  };
  const key = (a: Action, i: Input): string => `${a.id}\n${i.name}`;
  const isSort = (a: Action, i: Input): boolean => !!sorter && sorter.action.id === a.id && sorter.input.name === i.name;

  const search = (a: Action, i: Input): TemplateResult => {
    const k = key(a, i);
    const value = el.typing[k] ?? String(initialValue(i));
    return html`<label class="hyc-search">
      ${icon("search", 14)}
      <input type="search" .value=${live(value)} placeholder=${i.label} aria-label=${i.label}
        @input=${(e: Event) => {
          el.typing[k] = (e.target as HTMLInputElement).value;
          clearTimeout(el.timer);
          el.timer = setTimeout(() => {
            const v = el.typing[k];
            delete el.typing[k];
            apply(a, { [i.name]: v });
          }, SEARCH_DEBOUNCE_MS);
        }} />
    </label>`;
  };

  const sort = (a: Action, i: Input): TemplateResult => html`<label class="hyc-sort">
    ${icon("arrow-up-down", 14)}
    <select aria-label=${i.label} @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLSelectElement).value })}>
      ${(i.choices ?? []).map((c) => html`<option value=${c.value} ?selected=${c.value === String(initialValue(i))}>${c.label}</option>`)}
    </select>
  </label>`;

  // The control inside a filter's popover.
  const control = (a: Action, i: Input): TemplateResult => {
    const v = initialValue(i);
    switch (i.type) {
      case "multichoice": {
        const set = new Set(v as string[]);
        return html`<div class="hyc-pop-list" role="group" aria-label=${i.label}>
          ${(i.choices ?? []).map(
            (c) => html`<label><input type="checkbox" .checked=${live(set.has(c.value))}
              @change=${(e: Event) => {
                const on = (e.target as HTMLInputElement).checked;
                const next = (i.choices ?? []).map((x) => x.value).filter((x) => (x === c.value ? on : set.has(x)));
                apply(a, { [i.name]: next });
              }} />${c.label}</label>`,
          )}
        </div>`;
      }
      case "choice":
        return html`<div class="hyc-pop-list" role="radiogroup" aria-label=${i.label}>
          ${(i.choices ?? []).map(
            (c) => html`<label><input type="radio" name=${key(a, i)} .checked=${live(c.value === v)}
              @change=${() => ((el.open = ""), apply(a, { [i.name]: c.value }))} />${c.label}</label>`,
          )}
        </div>`;
      case "boolean":
        return html`<label class="hyc-pop-list"><input type="checkbox" .checked=${live(v === true)}
          @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLInputElement).checked })} />${i.label}</label>`;
      default:
        return html`<input class="hyc-pop-input" type=${i.type === "text" ? "text" : i.type} .value=${live(String(v ?? ""))} aria-label=${i.label}
          @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLInputElement).value })} />`;
    }
  };
  const empty = (i: Input): unknown => (i.type === "multichoice" ? [] : i.type === "boolean" ? false : "");
  const popover = (a: Action, i: Input): TemplateResult => html`<div class="hyc-popover" role="dialog" aria-label=${i.label}
    @keydown=${(e: KeyboardEvent) => e.key === "Escape" && el.setOpen("")}>
    <div class="hyc-popover-head">${i.label}</div>
    ${control(a, i)}
  </div>`;

  const filters = forms.flatMap((a) => (a.form ?? []).filter((i) => i.type !== "text" && !isSort(a, i)).map((i) => ({ a, i })));
  const searches = forms.flatMap((a) => (a.form ?? []).filter((i) => i.type === "text").map((i) => ({ a, i })));
  const sorts = forms.flatMap((a) => (a.form ?? []).filter((i) => isSort(a, i)).map((i) => ({ a, i })));
  const shown = filters.filter((f) => isSet(f.i) || el.open === key(f.a, f.i));
  const unset = filters.filter((f) => !shown.includes(f));

  return html`<div class="hyc-toolbar" role="search">
    ${searches.map((s) => search(s.a, s.i))}
    ${sorts.map((s) => sort(s.a, s.i))}
    ${shown.map(
      (f) => html`<span class="hyc-filter-chip" data-filter=${f.i.name}>
        <button type="button" class="hyc-chip-open" aria-expanded=${el.open === key(f.a, f.i) ? "true" : "false"} @click=${() => el.setOpen(key(f.a, f.i))}>
          <span class="hyc-chip-label">${f.i.label}</span>${isSet(f.i) && valueText(f.i) ? html`: ${valueText(f.i)}` : nothing}
        </button>
        ${isSet(f.i)
          ? html`<button type="button" class="hy-icon-button hyc-chip-clear" aria-label=${`Clear ${f.i.label}`}
              @click=${() => ((el.open = ""), apply(f.a, { [f.i.name]: empty(f.i) }))}>${icon("x", 12)}</button>`
          : nothing}
        ${el.open === key(f.a, f.i) ? popover(f.a, f.i) : nothing}
      </span>`,
    )}
    ${unset.length
      ? html`<span class="hyc-filter-add">
          <button type="button" class="hyc-add-filter" aria-expanded=${el.open === "+" ? "true" : "false"} @click=${() => el.setOpen("+")}>${icon("plus", 14)}Filter</button>
          ${el.open === "+"
            ? html`<div class="hyc-popover" role="menu" @keydown=${(e: KeyboardEvent) => e.key === "Escape" && el.setOpen("")}>
                ${unset.map((f) => html`<button type="button" role="menuitem" @click=${() => el.setOpen(key(f.a, f.i))}>${f.i.label}</button>`)}
              </div>`
            : nothing}
        </span>`
      : nothing}
  </div>`;
}

/** The table's toolbar for the page's query forms; it keeps its open popover across redraws. */
export function filterToolbar(view: ViewContext, sorter: SortInput | null): TemplateResult {
  return html`<hyc-filters .draw=${(el: FiltersElement) => toolbar(view, view.page, sorter, el)}></hyc-filters>`;
}

declare global {
  interface HTMLElementTagNameMap {
    "hyc-filters": FiltersElement;
  }
}
