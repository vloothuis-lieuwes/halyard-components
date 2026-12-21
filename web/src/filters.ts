import type { TreeNode } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { sortInput, type SortInput } from "./claims";
import { applyQuery, isToolbarForm, pageForms, splitForms, type FormField, type PageForm } from "./forms";
import { defineOnce, StateElement } from "./draw";
import { initialValue } from "./lensparts";
import { SearchTyping } from "./searchtyping";
import { icon } from "./ui";
import type { ViewContext } from "./view";
import { intlLocale, t } from "./i18n";
import { datePattern, formatDay, partsOf } from "./dates";
import type { DateControl } from "./datefield";
import "./datefield";

let filterIds = 0;

/** The state of the toolbar: which popover is open and the search text being typed. */
export class FiltersElement extends StateElement {
  /** "" when closed, "+" for the property list, else `<action>\n<input>`. */
  open = "";
  readonly typing = new SearchTyping(() => this.requestUpdate());
  /**
   * What a date filter's field holds that the page does not show yet, by
   * popover key: a date on its way, until the page shows it, or text that is
   * not a date, which is not sent. Cleared when the popover closes.
   */
  readonly dates = new Map<string, string>();
  private readonly ids = new Map<string, string>();

  setOpen(v: string): void {
    // A date field sets its typed text when it loses focus; it does so before the popover goes, as removal fires no blur in some browsers.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("hyc-date-field") && this.contains(active)) active.blur();
    this.open = this.open === v ? "" : v;
    this.dates.clear();
    this.requestUpdate();
  }

  /** A stable element id for a popover key, which may hold any characters. */
  idOf(k: string): string {
    let id = this.ids.get(k);
    if (!id) {
      id = `hyc-filter-${++filterIds}`;
      this.ids.set(k, id);
    }
    return id;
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
    this.typing.dispose();
  }
}
defineOnce("hyc-filters", FiltersElement);

/** Reports whether a filter input has a value. */
function isSet(i: FormField): boolean {
  const v = initialValue(i);
  return Array.isArray(v) ? v.length > 0 : i.type === "boolean" ? v === true : v !== "" && v !== undefined;
}

/** The labels of an input's value, for its chip. */
function valueText(i: FormField): string {
  const v = initialValue(i);
  const label = (s: string): string => i.choices.find((c) => c.value === s)?.label ?? s;
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (i.type === "boolean") return "";
  if (i.type === "date" && typeof v === "string" && partsOf(v)) return formatDay(v, datePattern(intlLocale()));
  return label(String(v));
}

/**
 * Draws the page's query forms as a compact toolbar: a search box for each
 * text input, a sort menu, and "+ Filter", which lists the other inputs and
 * opens a popover per input. A set filter shows as a chip that reopens its
 * popover or clears it. Every change opens the form's query path in place.
 */
function toolbar(view: ViewContext, all: readonly PageForm[], sorter: SortInput | null, el: FiltersElement): TemplateResult | typeof nothing {
  const forms = all.filter(isToolbarForm);
  if (forms.length === 0) return nothing;
  const key = (a: PageForm, i: FormField): string => `${a.id}\n${i.name}`;
  // What the user typed in the form's search boxes goes with the query of its other controls.
  const apply = (a: PageForm, values: Record<string, unknown>): void => applyQuery(view, a, { ...el.typing.claim(`${a.id}\n`), ...values });
  const isSort = (a: PageForm, i: FormField): boolean => !!sorter && sorter.form.id === a.id && sorter.input.name === i.name;

  const search = (a: PageForm, i: FormField): TemplateResult => {
    const k = key(a, i);
    const value = el.typing.shown(k, String(initialValue(i)));
    return html`<label class="hyc-search">
      ${icon("search", 16)}
      <input type="search" .value=${live(value)} placeholder=${searches.length === 1 ? t("search") : i.label} aria-label=${i.label}
        @focus=${() => el.typing.focus(k)}
        @blur=${() => el.typing.blur(k)}
        @input=${(e: Event) => el.typing.input(k, (e.target as HTMLInputElement).value, (v) => applyQuery(view, a, { [i.name]: v }))} />
    </label>`;
  };

  const sort = (a: PageForm, i: FormField): TemplateResult => html`<label class="hyc-sort">
    ${icon("chevrons-up-down", 16)}
    <select aria-label=${i.label} @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLSelectElement).value })}>
      ${i.choices.map((c) => html`<option value=${c.value} ?selected=${c.value === String(initialValue(i))}>${c.value === "" ? i.label : c.label}</option>`)}
    </select>
  </label>`;

  // The control inside a filter's popover.
  const control = (a: PageForm, i: FormField): TemplateResult => {
    const v = initialValue(i);
    switch (i.type) {
      case "multichoice": {
        const set = new Set(v as string[]);
        return html`<div class="hyc-pop-list" role="group" aria-label=${i.label}>
          ${i.choices.map(
            (c) => html`<label><input type="checkbox" .checked=${live(set.has(c.value))}
              @change=${(e: Event) => {
                const on = (e.target as HTMLInputElement).checked;
                const next = i.choices.map((x) => x.value).filter((x) => (x === c.value ? on : set.has(x)));
                apply(a, { [i.name]: next });
              }} />${c.label}</label>`,
          )}
        </div>`;
      }
      case "choice":
        return html`<div class="hyc-pop-list" role="radiogroup" aria-label=${i.label}>
          ${i.choices.map(
            (c) => html`<label><input type="radio" name=${key(a, i)} .checked=${live(c.value === v)}
              @change=${() => ((el.open = ""), apply(a, { [i.name]: c.value }))} />${c.label}</label>`,
          )}
        </div>`;
      case "boolean":
        return html`<label class="hyc-pop-list"><input type="checkbox" .checked=${live(v === true)}
          @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLInputElement).checked })} />${i.label}</label>`;
      case "date": {
        const k = key(a, i);
        const page = String(v ?? "");
        if (el.dates.get(k) === page) el.dates.delete(k);
        const c: DateControl = {
          id: el.idOf(k),
          value: el.dates.get(k) ?? page,
          label: i.label,
          set: (x) => {
            // Only a whole date or empty is sent; other text stays in the field, marked.
            if (x === page) el.dates.delete(k);
            else el.dates.set(k, x);
            if (x !== page && (x === "" || partsOf(x))) apply(a, { [i.name]: x });
            el.requestUpdate();
          },
          keep: () => {},
        };
        return html`<hyc-date-field .control=${c}></hyc-date-field>`;
      }
      default:
        return html`<input class="hyc-pop-input" type=${i.type === "text" ? "text" : i.type} .value=${live(String(v ?? ""))} aria-label=${i.label}
          @change=${(e: Event) => apply(a, { [i.name]: (e.target as HTMLInputElement).value })} />`;
    }
  };
  const empty = (i: FormField): unknown => (i.type === "multichoice" ? [] : i.type === "boolean" ? false : "");
  const popover = (a: PageForm, i: FormField): TemplateResult => html`<div class="hyc-popover" role="dialog" aria-label=${i.label}
    @keydown=${(e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && el.setOpen("")}>
    <div class="hyc-popover-head">${i.label}</div>
    ${control(a, i)}
  </div>`;

  const filters = forms.flatMap((a) => a.fields.filter((i) => i.type !== "text" && !isSort(a, i)).map((i) => ({ a, i })));
  const searches = forms.flatMap((a) => a.fields.filter((i) => i.type === "text").map((i) => ({ a, i })));
  const sorts = forms.flatMap((a) => a.fields.filter((i) => isSort(a, i)).map((i) => ({ a, i })));
  const shown = filters.filter((f) => isSet(f.i) || el.open === key(f.a, f.i));
  const unset = filters.filter((f) => !shown.includes(f));

  return html`<div class="hyc-toolbar" role="search">
    ${searches.map((s) => search(s.a, s.i))}
    ${shown.map(
      (f) => html`<span class="hyc-filter-chip" data-filter=${f.i.name}>
        <button type="button" class="hyc-chip-open" aria-expanded=${el.open === key(f.a, f.i) ? "true" : "false"} @click=${() => el.setOpen(key(f.a, f.i))}>
          <span class="hyc-chip-label">${f.i.label}</span>${isSet(f.i) && valueText(f.i) ? html`: ${valueText(f.i)}` : nothing}
        </button>
        ${isSet(f.i)
          ? html`<button type="button" class="hy-icon-button hyc-chip-clear" aria-label=${t("clear", f.i.label)}
              @click=${() => ((el.open = ""), apply(f.a, { [f.i.name]: empty(f.i) }))}>${icon("x", 12)}</button>`
          : nothing}
        ${el.open === key(f.a, f.i) ? popover(f.a, f.i) : nothing}
      </span>`,
    )}
    ${unset.length
      ? html`<span class="hyc-filter-add">
          <button type="button" class="hyc-add-filter" aria-expanded=${el.open === "+" ? "true" : "false"} @click=${() => el.setOpen("+")}>${icon("list-filter", 16)}${t("filter")}</button>
          ${el.open === "+"
            ? html`<div class="hyc-popover" role="menu" @keydown=${(e: KeyboardEvent) => e.key === "Escape" && el.setOpen("")}>
                ${unset.map((f) => html`<button type="button" role="menuitem" @click=${() => el.setOpen(key(f.a, f.i))}>${f.i.label}</button>`)}
              </div>`
            : nothing}
        </span>`
      : nothing}
    ${sorts.map((s) => sort(s.a, s.i))}
  </div>`;
}

/** The toolbar for the page's query forms (vocabulary 5.1); it keeps its open popover across redraws. */
export function filterToolbar(view: ViewContext, forms: readonly PageForm[], sorter: SortInput | null): TemplateResult {
  return html`<hyc-filters .draw=${(el: FiltersElement) => toolbar(view, forms, sorter, el)}></hyc-filters>`;
}

/** What {@link toolbarForms} gives a lens. */
export interface ToolbarForms {
  /** The tree without its page forms. */
  root: TreeNode;
  /** The page forms with form actions, for the lens's own controls. */
  forms: PageForm[];
  /** The sort input of the toolbar forms, if any. */
  sorter: SortInput | null;
  /** The page forms the lens leaves to the core client, then the toolbar: what the lens draws above its content. */
  head: TemplateResult;
}

/**
 * Splits root for a list lens (table, board, timeline): the lens claims
 * every toolbar form (vocabulary 5.1) and draws it as the compact toolbar,
 * and also claims the page forms claims picks for its other controls.
 * sortFields are the fields the lens can sort by, if it knows them (see
 * {@link sortInput}).
 */
export function toolbarForms(view: ViewContext, root: TreeNode, claims: (f: PageForm) => boolean = () => false, sortFields?: readonly string[]): ToolbarForms {
  const forms = pageForms(view.resolver, root);
  const sorter = sortInput(forms, sortFields);
  const split = splitForms(view, root, (f) => isToolbarForm(f) || claims(f));
  return { root: split.root, forms, sorter, head: html`${split.forms}${filterToolbar(view, forms, sorter)}` };
}

declare global {
  interface HTMLElementTagNameMap {
    "hyc-filters": FiltersElement;
  }
}
