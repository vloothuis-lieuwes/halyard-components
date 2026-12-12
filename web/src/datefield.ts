import type { InputControl, InputRenderer } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { datePattern, daysInMonth, firstDayOfWeek, formatDay, type IsoDay, parseDay, partsOf, patternHint, plusDays, plusMonths, todayIn, weekday } from "./dates";
import { intlLocale, intlTimeZone, t } from "./i18n";

const CALENDAR_ICON = html`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;

/** A UTC-noon instant of a day, for Intl formatting. */
function instant(day: IsoDay): Date {
  const p = partsOf(day)!;
  const d = new Date(Date.UTC(2000, p.m - 1, p.d, 12));
  d.setUTCFullYear(p.y);
  return d;
}

const formats = new Map<string, Intl.DateTimeFormat | null>();

/** Day in the shell locale with opts, in the Gregorian calendar the grid uses and Latin digits. */
function fmt(day: IsoDay, opts: Intl.DateTimeFormatOptions): string {
  const locale = intlLocale();
  const key = `${locale ?? ""}|${JSON.stringify(opts)}`;
  let f = formats.get(key);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC", calendar: "gregory", numberingSystem: "latn" });
    } catch {
      f = null;
    }
    formats.set(key, f);
  }
  return f ? f.format(instant(day)) : day;
}

/**
 * What a date field reads and sets: a core form input, a toolbar filter or
 * an inline table cell. Give a new object for each draw: the field takes
 * the value again when the object changes and the value is not the one it
 * set.
 */
export interface DateControl {
  /** The id of the text field. */
  readonly id: string;
  /** The value: `YYYY-MM-DD`, empty, or text that is not a date. */
  readonly value: string;
  /** The accessible name, when no label names the field by its id. */
  readonly label?: string;
  readonly required?: boolean;
  readonly placeholder?: string;
  /** Whether the owner marks the value as wrong, such as after a refusal. */
  readonly invalid?: boolean;
  /** The id of the owner's own problem text for this value. */
  readonly describedBy?: string;
  /** Sets the value: on Enter, on leaving the field and on a pick. */
  set(value: string): void;
  /** Keeps the value after a pick (spec 6.5.4). */
  keep(): void;
}

/**
 * The date field (core input type `date`): a text field in the shell's
 * language, such as `24-12-2026` for nl, with a calendar dialog (WAI-ARIA
 * APG date picker dialog). The value it sets stays `YYYY-MM-DD`. Text that
 * is not a date is set as typed, so the server refuses it rather than a
 * stored date being cleared.
 */
export class DateFieldElement extends LitElement {
  static override properties = { control: { attribute: false }, open: { state: true }, view: { state: true }, text: { state: true }, checked: { state: true } };

  control?: DateControl;
  /** Whether the calendar is open. */
  open = false;
  /** The day that has focus in the calendar. */
  view: IsoDay = "";
  /** The text in the field. */
  text = "";
  /** Whether the user left the field or picked since typing: only then is a non-date marked. */
  checked = true;
  private focusDay = false;
  private current = "";

  /** The value the field sets: an ISO day, `""`, or the typed text when it is not a date. */
  get value(): string {
    return this.current;
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Drawn again later, it starts closed, with no listener to restore.
    this.open = false;
    this.unlisten();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const v = this.control?.value ?? "";
    // A value other than the one this field set, such as the page's value
    // after a save or after Escape dropped the draft, replaces the text.
    if (changed.has("control") && (v !== this.current || this.control === undefined || !this.hasUpdated)) {
      this.current = v;
      this.checked = true;
      this.text = partsOf(v) ? formatDay(v, datePattern(intlLocale())) : v;
    }
  }

  protected override updated(): void {
    if (this.open) this.place();
    if (this.focusDay && this.open) {
      this.focusDay = false;
      this.querySelector<HTMLElement>(`[data-day="${this.view}"]`)?.focus();
    }
  }

  private field(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>("input.hyc-date-text");
  }

  private set(v: string): void {
    this.current = v;
    // Core applies a form that applies as the user types (spec 6.5.1).
    this.control?.set(v);
  }

  private onText = (e: Event): void => {
    // Typing sets nothing: Enter, leaving or a pick does (spec 6.5.4), so a form that applies as the user types runs once, on a whole date.
    e.stopPropagation();
    this.text = (e.target as HTMLInputElement).value;
    this.checked = false;
  };

  /** Sets what the field holds now: the date, empty, or the text that is not a date, so it is checked and never lost. */
  private commit(): void {
    const d = parseDay(this.text, datePattern(intlLocale()));
    const v = d ?? this.text;
    if (v !== this.current) this.set(v);
  }

  private onBlur = (e: FocusEvent): void => {
    // Moving to the calendar button or the calendar is not leaving the field.
    const to = e.relatedTarget as Node | null;
    if (to && this.contains(to)) return;
    // Runs before the form's focusout keeps the input.
    this.commit();
    this.checked = true;
    if (partsOf(this.current)) this.text = formatDay(this.current, datePattern(intlLocale()));
  };

  private onFieldKey = (e: KeyboardEvent): void => {
    if (e.key === "Enter" && !e.isComposing) {
      // Before the form runs its Enter action or keeps the input.
      this.commit();
      this.checked = true;
    } else if (e.key === "ArrowDown" && e.altKey) {
      e.preventDefault();
      this.show();
    } else if (e.key === "Escape" && this.open) {
      e.preventDefault();
      this.close(false);
    } else if (e.key === "Escape" && !e.isComposing && this.text !== this.shownText()) {
      // Escape undoes typing not yet set; with nothing typed, it reaches the form, which drops the draft.
      e.preventDefault();
      this.text = this.shownText();
      this.checked = true;
    }
  };

  /** The text the field shows for its current value. */
  private shownText(): string {
    return partsOf(this.current) ? formatDay(this.current, datePattern(intlLocale())) : this.current;
  }

  private onOutside = (e: Event): void => {
    if (!e.composedPath().includes(this)) this.close(false);
  };

  private frame = 0;

  /** Follows the field on scroll and resize, at most once a frame. */
  private onMove = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.open) this.place();
    });
  };

  private listen(): void {
    document.addEventListener("pointerdown", this.onOutside, true);
    // Scroll does not bubble; a capturing listener sees every scroller.
    document.addEventListener("scroll", this.onMove, { capture: true, passive: true });
    window.addEventListener("resize", this.onMove);
    window.visualViewport?.addEventListener("resize", this.onMove);
    window.visualViewport?.addEventListener("scroll", this.onMove);
  }

  private unlisten(): void {
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("scroll", this.onMove, { capture: true });
    window.removeEventListener("resize", this.onMove);
    window.visualViewport?.removeEventListener("resize", this.onMove);
    window.visualViewport?.removeEventListener("scroll", this.onMove);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /**
   * Shows the calendar in the top layer, under the field (above it when
   * there is no room below), so no scroller, popover or container clips or
   * moves it. It closes when the field scrolls out of sight.
   */
  private place(): void {
    const cal = this.querySelector<HTMLElement>(".hyc-calendar");
    const box = this.querySelector<HTMLElement>(".hyc-date");
    if (!cal || !box) return;
    const r = box.getBoundingClientRect();
    // A field that is hidden or scrolled out of sight closes its calendar.
    if (hasLayout() && ((r.width === 0 && r.height === 0) || !visible(box, r))) {
      this.close(false);
      return;
    }
    if (typeof cal.showPopover === "function" && !cal.matches(":popover-open")) cal.showPopover();
    const w = cal.offsetWidth;
    const h = cal.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const gap = 4;
    let top = r.bottom + gap;
    if (top + h > vh && r.top - gap - h >= 0) top = r.top - gap - h;
    top = Math.max(gap, Math.min(top, vh - h - gap));
    // Aligned to the field's end, as the calendar button is.
    const rtl = getComputedStyle(this).direction === "rtl";
    let left = rtl ? r.left : r.right - w;
    left = Math.max(gap, Math.min(left, vw - w - gap));
    cal.style.top = `${Math.round(top)}px`;
    cal.style.left = `${Math.round(left)}px`;
  }

  private show(): void {
    if (this.open) return;
    // Typed text is set first, so closing the calendar by a press outside keeps it, and the grid opens at it.
    this.commit();
    const tz = intlTimeZone();
    this.view = partsOf(this.current) ? this.current : todayIn(tz);
    this.open = true;
    this.focusDay = true;
    this.listen();
  }

  private close(focusButton: boolean): void {
    if (!this.open) return;
    // Focus moves before the dialog goes, so its removal is not leaving the input.
    if (focusButton) this.querySelector<HTMLElement>(".hyc-date-button")?.focus();
    this.open = false;
    this.unlisten();
  }

  private pick(day: IsoDay): void {
    this.text = formatDay(day, datePattern(intlLocale()));
    this.checked = true;
    this.set(day);
    // Focus moves before the dialog goes, so leaving the dialog is a move inside the input.
    this.field()?.focus();
    this.close(false);
    this.control?.keep();
  }

  private move(day: IsoDay): void {
    this.view = day;
    this.focusDay = true;
  }

  /** Shows another month; focus stays on the month button (APG). */
  private browse(day: IsoDay): void {
    this.view = day;
  }

  private onGridKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const first = firstDayOfWeek(intlLocale());
    const d = this.view;
    const back = (weekday(d) - first + 7) % 7;
    // In a right-to-left page, the next day is on the left.
    const ltr = getComputedStyle(this).direction === "rtl" ? -1 : 1;
    const moves: Record<string, () => IsoDay> = {
      ArrowLeft: () => plusDays(d, -ltr),
      ArrowRight: () => plusDays(d, ltr),
      ArrowUp: () => plusDays(d, -7),
      ArrowDown: () => plusDays(d, 7),
      Home: () => plusDays(d, -back),
      End: () => plusDays(d, 6 - back),
      PageUp: () => plusMonths(d, e.shiftKey ? -12 : -1),
      PageDown: () => plusMonths(d, e.shiftKey ? 12 : 1),
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      this.move(m());
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      this.pick(d);
    }
  };

  private onDialogKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      // Prevented, so the form does not also drop the draft.
      e.preventDefault();
      this.close(true);
      return;
    }
    if (e.key !== "Tab") return;
    // Focus stays in the dialog: previous month, next month, the day.
    const stops = [...this.querySelectorAll<HTMLElement>(".hyc-calendar-head button"), this.querySelector<HTMLElement>(`[data-day="${this.view}"]`)].filter((x): x is HTMLElement => !!x);
    const i = stops.indexOf(document.activeElement as HTMLElement);
    const next = stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  /** A press on the calendar button leaves focus on the text field, as Safari does not focus a pressed button. */
  private keepFocus = (e: PointerEvent | MouseEvent): void => {
    if (e.button === 0) e.preventDefault();
  };

  private onLeave = (e: FocusEvent): void => {
    if (this.open && !this.contains(e.relatedTarget as Node | null) && e.relatedTarget !== null) this.close(false);
  };

  private calendar(id: string): TemplateResult {
    const first = firstDayOfWeek(intlLocale());
    const start = `${this.view.slice(0, 8)}01`;
    const lead = (weekday(start) - first + 7) % 7;
    const p = partsOf(this.view)!;
    const count = daysInMonth(p.y, p.m);
    const cells: (IsoDay | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => plusDays(start, i))];
    while (cells.length % 7) cells.push(null);
    const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
    // 2026-12-06 is a Sunday.
    const names = Array.from({ length: 7 }, (_, i) => plusDays("2026-12-06", (first + i) % 7));
    const month = fmt(this.view, { month: "long", year: "numeric" });
    const today = todayIn(intlTimeZone());
    const label = (d: IsoDay): string => fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return html`<div class="hyc-calendar" id=${id} popover="manual" tabindex="-1" role="dialog" aria-modal="true" aria-label=${t("chooseDate")} @keydown=${this.onDialogKey}>
      <div class="hyc-calendar-head">
        <button type="button" class="hy-icon-button" aria-label=${t("previousMonth")} @click=${() => this.browse(plusMonths(this.view, -1))}>‹</button>
        <span class="hyc-calendar-month" id=${`${id}-month`} aria-live="polite">${month}</span>
        <button type="button" class="hy-icon-button" aria-label=${t("nextMonth")} @click=${() => this.browse(plusMonths(this.view, 1))}>›</button>
      </div>
      <table role="grid" aria-labelledby=${`${id}-month`} @keydown=${this.onGridKey}>
        <thead>
          <tr>
            ${names.map((n) => html`<th scope="col" abbr=${fmt(n, { weekday: "long" })}>${fmt(n, { weekday: "short" })}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${weeks.map(
            (w) => html`<tr>
              ${w.map((d) =>
                d === null
                  ? html`<td></td>`
                  : html`<td data-day=${d} tabindex=${d === this.view ? 0 : -1} aria-selected=${d === this.current ? "true" : "false"} aria-label=${label(d)}
                      aria-current=${d === today ? "date" : nothing} class=${d === this.current ? "hyc-day-chosen" : ""} @click=${() => this.pick(d)}>${Number(d.slice(8))}</td>`,
              )}
            </tr>`,
          )}
        </tbody>
      </table>
    </div>`;
  }

  protected override render(): TemplateResult {
    const c = this.control;
    if (!c) return html``;
    const locale = intlLocale();
    const hint = patternHint(locale);
    const own = this.checked && this.current !== "" && !partsOf(this.current);
    const invalid = own || !!c.invalid;
    const dialog = `${c.id}-calendar`;
    const err = `${c.id}-date-hint`;
    const form = `${c.id}-date-form`;
    return html`<div class="hyc-date" @focusout=${this.onLeave}>
      <input id=${c.id} class="hyc-date-text" type="text" autocomplete="off" ?required=${c.required} aria-label=${c.label || nothing}
        placeholder=${c.placeholder || hint} aria-invalid=${invalid ? "true" : nothing} aria-describedby=${[c.describedBy, own ? err : form].filter(Boolean).join(" ")}
        .value=${live(this.text)} @input=${this.onText} @change=${(e: Event) => e.stopPropagation()} @blur=${this.onBlur} @keydown=${this.onFieldKey} />
      <button type="button" class="hyc-date-button" aria-label=${t("chooseDate")} aria-haspopup="dialog" aria-expanded=${this.open ? "true" : "false"}
        aria-controls=${dialog} @pointerdown=${this.keepFocus} @mousedown=${this.keepFocus} @click=${() => (this.open ? this.close(false) : this.show())}>${CALENDAR_ICON}</button>
      ${this.open ? this.calendar(dialog) : nothing}
      <span class="hy-visually-hidden" id=${form}>${hint}</span>
    </div>
    ${own ? html`<span class="hy-visually-hidden" id=${err}>${t("notADate", hint)}</span>` : nothing}`;
  }
}

if (!customElements.get("hyc-date-field")) customElements.define("hyc-date-field", DateFieldElement);

/** Whether the page has layout: jsdom gives every box a zero size, and no field is ever out of sight there. */
function hasLayout(): boolean {
  return document.documentElement.clientWidth > 0;
}

/** Whether the box at r is in the viewport and not scrolled out of a scroller around el. */
function visible(el: HTMLElement, r: DOMRect): boolean {
  const root = document.documentElement;
  if (r.bottom < 0 || r.top > root.clientHeight || r.right < 0 || r.left > root.clientWidth) return false;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p);
    if (o.overflowX === "visible" && o.overflowY === "visible") continue;
    const s = p.getBoundingClientRect();
    if (r.bottom <= s.top || r.top >= s.bottom || r.right <= s.left || r.left >= s.right) return false;
  }
  return true;
}

/** The date field's control for a core input: its value, label and rules. */
export function inputDateControl(c: InputControl): DateControl {
  return { id: c.id, value: c.value, required: c.props.required, placeholder: c.props.placeholder, set: (v) => c.set(v), keep: () => c.keep() };
}

/** The control of a `date` input: the date field. */
export const dateInput: InputRenderer = (c) => html`<hyc-date-field .control=${inputDateControl(c)}></hyc-date-field>`;
