import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { CLASSES, isCount, resolveClass, type SizeClass } from "./layout";
import { t } from "./i18n";

export const INPUT_LAYOUT = "halyard-components.layout";
type Mode = "inline" | "drill";
type Cell = { id: string; span?: Partial<Record<SizeClass, number>>; presentation?: Partial<Record<SizeClass, Mode>> };
const mode = (v: unknown): v is Mode => v === "inline" || v === "drill";

function validMap(value: unknown, valid: (v: unknown) => boolean): boolean {
  if (value === undefined) return true;
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([k, v]) => CLASSES.includes(k as SizeClass) && valid(v));
}

/** Unknown fields or unknown choices stay editable as the original text. */
export function parseLayout(text: string, ids: Set<string>): Cell[] | null {
  if (text.length > 65536) return null;
  let cells: unknown;
  try { cells = JSON.parse(text || "[]"); } catch { return null; }
  if (!Array.isArray(cells) || cells.length > 32) return null;
  const seen = new Set<string>();
  for (const cell of cells) {
    if (!cell || !ids.has(cell.id) || seen.has(cell.id) || Object.keys(cell).some((k) => !["id", "span", "presentation"].includes(k)) ||
        !validMap(cell.span, isCount) || !validMap(cell.presentation, mode)) return null;
    seen.add(cell.id);
  }
  return cells;
}

/** One group per control. It previews the same inheritance as grid and area. */
class LayoutEditor extends LitElement {
  static override properties = { control: { attribute: false }, size: { state: true }, cells: { state: true } };
  declare control: InputControl;
  private size: SizeClass = "wide";
  private cells: Cell[] | null = [];
  private labels = new Map<string, string>();
  private last?: string;

  protected override createRenderRoot() { return this; }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("control")) return;
    const c = this.control;
    this.labels = new Map(c.props.choices.map((x) => [x.value, x.label]));
    if (this.last !== c.value || this.cells?.some((x) => !this.labels.has(x.id))) {
      this.last = c.value;
      this.cells = parseLayout(c.value, new Set(this.labels.keys()));
    }
  }

  private change(cells: Cell[], focus?: string): void {
    if (this.control.readonly || cells.length > 32) return;
    this.cells = cells;
    this.last = JSON.stringify(cells);
    this.control.set(this.last);
    this.control.keep();
    if (focus) void this.updateComplete.then(() => {
      [...this.querySelectorAll<HTMLButtonElement>(".hyc-layout-cell")].find((b) => b.dataset.id === focus)?.focus();
    });
  }

  private setHint(id: string, key: "span" | "presentation", value: string): void {
    if (!this.cells) return;
    this.change(this.cells.map((cell) => {
      if (cell.id !== id) return cell;
      const next = { ...cell, [key]: { ...cell[key], [this.size]: value ? (key === "span" ? Number(value) : value) : undefined } };
      return next;
    }));
  }

  private move(index: number, by: number): void {
    const cells = [...(this.cells ?? [])];
    if (!cells[index] || !cells[index + by]) return;
    const [cell] = cells.splice(index, 1);
    cells.splice(index + by, 0, cell!);
    this.change(cells, cell!.id);
  }

  protected override render() {
    const c = this.control;
    const cells = this.cells;
    if (!c) return nothing;
    if (!cells) return html`<textarea id=${c.id} aria-labelledby=${c.labelId} ?readonly=${c.readonly} .value=${c.value}></textarea>`;
    const available = c.props.choices.filter((choice) => !cells.some((cell) => cell.id === choice.value));
    return html`<div class="hyc-layout" role="group" id=${c.id} aria-labelledby=${c.labelId} tabindex="-1"
      @input=${(e: Event) => e.stopPropagation()}>
      <label>${t("layoutSize")} <select class="hyc-layout-size" @change=${(e: Event) => { this.size = (e.target as HTMLSelectElement).value as SizeClass; }}>
        ${CLASSES.map((size) => html`<option value=${size} .selected=${size === this.size}>${size}</option>`)}
      </select></label>
      <div class="hyc-layout-preview">
        ${repeat(cells, (x) => x.id, (cell, i) => {
          const label = this.labels.get(cell.id)!;
          const span = resolveClass(cell.span, this.size, isCount) ?? 12;
          const drill = resolveClass(cell.presentation, this.size, mode) === "drill";
          return html`<button class="hyc-layout-cell" data-id=${cell.id} type="button" style=${styleMap({ gridColumn: "span " + span })}
            @click=${() => this.querySelectorAll<HTMLElement>(".hyc-layout-row")[i]?.focus()}>
            ${label} · ${span}/12 ${drill ? t("layoutDrill") : ""}
          </button>`;
        })}
      </div>
      ${repeat(cells, (x) => x.id, (cell, i) => {
        const label = this.labels.get(cell.id)!;
        return html`<fieldset class="hyc-layout-row" tabindex="-1" ?disabled=${c.readonly}>
          <legend>${label}</legend>
          <label>${t("layoutSpan")} <select @change=${(e: Event) => this.setHint(cell.id, "span", (e.target as HTMLSelectElement).value)}>
            <option value="" .selected=${!cell.span?.[this.size]}>${t("layoutInherit")}</option>
            ${Array.from({ length: 12 }, (_, i) => i + 1).map((n) => html`<option .selected=${n === cell.span?.[this.size]} value=${n}>${n}/12</option>`)}
          </select></label>
          <label>${t("layoutOpen")} <select @change=${(e: Event) => this.setHint(cell.id, "presentation", (e.target as HTMLSelectElement).value)}>
            <option value="" .selected=${!cell.presentation?.[this.size]}>${t("layoutInherit")}</option>
            <option value="inline" .selected=${cell.presentation?.[this.size] === "inline"}>${t("layoutInline")}</option>
            <option value="drill" .selected=${cell.presentation?.[this.size] === "drill"}>${t("layoutDrill")}</option>
          </select></label>
          <div class="hy-buttons">
            <button type="button" aria-label=${t("layoutEarlier", label)} ?disabled=${!i} @click=${() => this.move(i, -1)}>↑</button>
            <button type="button" aria-label=${t("layoutLater", label)} ?disabled=${i === cells.length - 1} @click=${() => this.move(i, 1)}>↓</button>
            <button type="button" aria-label=${t("layoutRemove", label)} @click=${() => this.change(cells.filter((x) => x !== cell))}>×</button>
          </div>
        </fieldset>`;
      })}
      ${!c.readonly && available.length && cells.length < 32 ? html`<div class="hy-buttons">${available.map((x) => html`
        <button type="button" @click=${() => this.change([...cells, { id: x.value }], x.value)}>${t("layoutAdd", x.label)}</button>`)}</div>` : nothing}
    </div>`;
  }
}
if (!customElements.get("hyc-layout-editor")) customElements.define("hyc-layout-editor", LayoutEditor);
export const layoutInput: InputRenderer = (c) => html`<hyc-layout-editor .control=${c}></hyc-layout-editor>`;
