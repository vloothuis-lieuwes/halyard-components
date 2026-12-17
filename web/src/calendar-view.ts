import { tabbedBody } from "./tabs-view";
import { type Action, type Block } from "@sourcehaven/halyard";
import { itemName } from "./names";
import { splitLead } from "./draw";
import { plainClick, type Renderers } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import { styleMap } from "lit/directives/style-map.js";
import { addDays, anchorOf, covers, dayAt, daysBetween, instantAt, minutesAt, parseDay, periodLabel, shiftIso, stepAnchor, timeLabel, toEvent, viewDays, type CalEvent, type Day } from "./calendar";
import { claimedActions, isSamePageNav } from "./claims";
import { applyQuery, formCaption, isPeriodForm, isSourceForm, pageForms, splitForms } from "./forms";
import { colorClass, fieldText } from "./format";
import { initialValue } from "./lensparts";
import { fieldValue, icon, lensFrame, toneMark } from "./ui";
import { firstNavigation, gestureOf, viewOf, type ViewContext } from "./view";
import { actionDrag, blockProps, CHECK_OK, checkLens, choiceColors, decodeCalendarV1, lookOf, MAX_SLOTS, T, type BlockProps } from "./vocab";
import { intlLocale, t } from "./i18n";
import { msg } from "@sourcehaven/halyard/lit";
import { SearchTyping } from "./searchtyping";

/** Height in pixels of one hour in week and day view. */
const HOUR = 44;
/** Events a month cell shows before "+N more". */
const LIMIT = 3;
const hours = Array.from({ length: 24 }, (_, i) => i);

interface Item {
  block: Block;
  ev: CalEvent;
}

/** The records of a page with a span as calendar events, in the user's time zone. */
function itemsOf(blocks: readonly Block[]): Item[] {
  return blocks
    .filter((b) => b.type === T.record)
    .flatMap((b) => {
      const s = blockProps(b).span;
      const ev = s ? toEvent(b.id, s.start, s.end) : null;
      return ev ? [{ block: b, ev }] : [];
    });
}

const dragAction = (view: ViewContext, b: Block): Action | undefined =>
  view.resolver.blockActions(b.id).find((a) => gestureOf(a) === "drag" && actionDrag(a)?.mode === "move");

/* Fields of an event card: those with a look (a slot, tone or scale) are tags; the rest are lines, except dates, which the grid already shows. */
const looks = (p: BlockProps, field: string | undefined): boolean => {
  const l = field ? lookOf(p, field) : {};
  return !!(l.tone || l.scale || l.slot !== undefined);
};
const tags = (b: Block) => {
  const p = blockProps(b);
  return p.fields.filter((f) => f.value && looks(p, f.field));
};
const lines = (b: Block) => {
  const p = blockProps(b);
  return p.fields.filter((f) => f.value && !looks(p, f.field) && !/^\d{4}-\d{2}-\d{2}/.test(f.value)).slice(0, 2);
};

const dayNum = (d: Day): number => parseDay(d)!.getDate();

/**
 * The state of one calendar screen: the month cells opened past "+N more",
 * and the event being dragged with the cell under it. Light DOM, so the
 * stylesheet applies; the lens hands it the view on every draw.
 */
export class HycCalendar extends LitElement {
  static override properties = { view: { attribute: false }, blocks: { attribute: false } };
  declare blocks: readonly Block[];
  declare view: ViewContext;
  expanded = new Set<Day>();
  dragging: { id: string; grab: Day; offsetMin: number } | null = null;
  over = "";
  /** What the user typed in the search box (core 10.1). */
  readonly typing = new SearchTyping(() => this.requestUpdate());
  private scroller: HTMLElement | null = null;

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.typing.dispose();
  }

  /** In week and day view, scroll the hours to the morning once per grid. */
  protected override updated(): void {
    const el = this.querySelector<HTMLElement>(".hy-cal-scroll");
    if (el && el !== this.scroller) el.scrollTop = 7 * HOUR;
    this.scroller = el;
  }

  private dragStart(e: DragEvent, x: Item, d: Day, timed: boolean): void {
    if (!dragAction(this.view, x.block)) return;
    let offsetMin = 0;
    if (timed && !x.ev.allDay && e.currentTarget instanceof HTMLElement) {
      const r = e.currentTarget.getBoundingClientRect();
      offsetMin = (((e.clientY ?? 0) - r.top) / HOUR) * 60 || 0;
    }
    this.dragging = { id: x.block.id, grab: d, offsetMin };
    e.dataTransfer?.setData("text/plain", x.block.id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  }

  private dragEnd(): void {
    this.dragging = null;
    if (this.over) {
      this.over = "";
      this.requestUpdate();
    }
  }

  private dragOver(e: DragEvent, key: string): void {
    if (!this.dragging) return;
    e.preventDefault();
    if (this.over !== key) {
      this.over = key;
      this.requestUpdate();
    }
  }

  /** Drops the dragged event on day d, at minutes past midnight in the time grid; fills start and end. */
  private dropOn(e: DragEvent, d: Day, minutes?: number): void {
    const g = this.dragging;
    this.dragging = null;
    this.over = "";
    this.requestUpdate();
    if (!g) return;
    e.preventDefault();
    const x = itemsOf(this.blocks).find((i) => i.block.id === g.id);
    const a = x && dragAction(this.view, x.block);
    const s = x && blockProps(x.block).span;
    if (!x || !a || !s) return;
    const dd = daysBetween(g.grab, d);
    if (x.ev.allDay) {
      if (dd === 0) return;
      this.view.run(a, { subject: x.block.id, values: { start: shiftIso(s.start, dd), end: shiftIso(s.end, dd) } });
      return;
    }
    // A timed event keeps its wall-clock time in the app's time zone, also across a DST change.
    let target = minutesAt(x.ev.start);
    if (minutes !== undefined && Number.isFinite(minutes)) target = Math.round((minutes - g.offsetMin) / 15) * 15;
    const ms = instantAt(addDays(dayAt(x.ev.start), dd), target) - (x.ev.start - (x.ev.start % 60_000));
    if (ms === 0) return;
    this.view.run(a, { subject: x.block.id, values: { start: shiftIso(s.start, 0, ms), end: shiftIso(s.end, 0, ms) } });
  }

  protected override render(): TemplateResult | typeof nothing {
    const view = this.view;
    if (!view) return nothing;
    const props = decodeCalendarV1(view.page.props ?? {}).value;
    const mode = props.view || "month";
    const today = dayAt(Date.now());
    const anchor: Day = parseDay(props.anchor) ? props.anchor : today;
    const days = viewDays(mode, anchor);
    const label = periodLabel(mode, anchor);
    const actions = view.resolver.pageActions();
    const forms = pageForms(view.resolver, view.resolver.root);
    const period = forms.find(isPeriodForm);
    const navs = actions.filter((a) => isSamePageNav(a, view.page));
    const prev = navs.find((a) => anchorOf(a.to!) && anchorOf(a.to!) < anchor) ?? null;
    const next = navs.find((a) => anchorOf(a.to!) > anchor) ?? null;
    const views = period?.fields.find((i) => i.name === "view")?.choices ?? [];
    const searchInput = period?.fields.find((i) => i.type === "text") ?? null;
    const sources = forms.find(isSourceForm) ?? null;
    const items = itemsOf(this.blocks);
    const selected = view.selected;

    /* The period form opens its query path: the same page with another query updates in place. */
    const go = (viewName: string, a: Day): void => {
      if (!period) return;
      // What the user typed in the search box goes with the new period.
      const typed = this.typing.claim("q");
      applyQuery(view, period, { ...(searchInput && "" in typed ? { [searchInput.name]: typed[""] } : {}), view: viewName, anchor: a });
    };
    const search = (e: Event): void => {
      this.typing.input("q", (e.target as HTMLInputElement).value, (text) => {
        if (period && searchInput) applyQuery(view, period, { [searchInput.name]: text });
      });
    };
    // Source toggles: one chip per choice. An input named "hide" lists the hidden sources, so a chip is on when its source is not in it.
    const sourceChips = (): TemplateResult | typeof nothing => {
      const input = sources?.fields[0];
      if (!sources || !input) return nothing;
      const hides = input.name === "hide";
      const set = new Set(initialValue(input) as string[]);
      // A source without a swatch from the server takes slot i + 1 (slot 0 past the 12th).
      const sent = choiceColors(sources.query!.props, input.name);
      const slotAt = (v: string, i: number): number => sent?.[v] ?? (i < MAX_SLOTS ? i + 1 : 0);
      const toggle = (v: string): void => {
        const next = input.choices.map((c) => c.value).filter((x) => (x === v ? !set.has(x) : set.has(x)));
        applyQuery(view, sources, { [input.name]: next });
      };
      return html`<div class="hy-cal-sources" role="group" aria-label=${sources.query!.label}>
        ${input.choices.map((c, i) => {
          const on = hides ? !set.has(c.value) : set.has(c.value);
          return html`<button type="button" class="hy-cal-source ${colorClass(slotAt(c.value, i))}" aria-pressed=${on ? "true" : "false"}
            @click=${() => toggle(c.value)}><span class="hy-cal-source-dot" aria-hidden="true"></span>${c.label}</button>`;
        })}
      </div>`;
    };
    const step = (dir: number): void => {
      const a = dir < 0 ? prev : next;
      if (a) view.run(a);
      else go(mode, stepAnchor(mode, anchor, dir));
    };
    const onDay = (d: Day, allDay?: boolean): Item[] =>
      items
        .filter((x) => covers(x.ev, d) && (allDay === undefined || x.ev.allDay === allDay))
        .sort((a, b) => Number(b.ev.allDay) - Number(a.ev.allDay) || a.ev.start - b.ev.start);
    const nav = (b: Block): Action | undefined => firstNavigation(view.resolver.blockActions(b.id).filter((a) => a.scope.level === "block"));
    const href = (b: Block): string | undefined => {
      const a = nav(b);
      const to = a ? view.resolver.fill(a, b.id) : null;
      return (to && view.href(to)) || undefined;
    };
    const open = (e: MouseEvent, b: Block): void => {
      view.select(b.id);
      const a = nav(b);
      if (!a || !plainClick(e)) return;
      e.preventDefault();
      view.run(a, { subject: b.id });
    };
    const inMonth = (d: Day): boolean => mode !== "month" || d.slice(0, 7) === anchor.slice(0, 7);
    const continues = (x: Item, d: Day): boolean => x.ev.allDay && x.ev.first < d && addDays(d, 0) !== x.ev.first;
    const evClass = (x: Item, extra: string[] = []): string => {
      const p = blockProps(x.block);
      return ["hy-cal-event", ...extra, `hy-tone--${p.tone}`, colorClass(p.color)].filter(Boolean).join(" ");
    };
    const draggable = (b: Block): string => (dragAction(view, b) ? "true" : "false");

    const monthEvent = (x: Item, d: Day): TemplateResult => {
      const p = blockProps(x.block);
      const t = tags(x.block);
      return html`<a href=${ifDefined(href(x.block))}
        class=${evClass(x, [!x.ev.allDay ? "hy-cal-event--timed" : "", continues(x, d) ? "hy-cal-event--cont" : "", selected === x.block.id ? "hy-selected" : ""])}
        data-hy-block=${x.block.id} draggable=${draggable(x.block)} tabindex="0"
        @click=${(e: MouseEvent) => open(e, x.block)} @focus=${() => view.select(x.block.id)}
        @dragstart=${(e: DragEvent) => this.dragStart(e, x, d, false)} @dragend=${() => this.dragEnd()}>
        <span class="hy-cal-event-line">
          ${!x.ev.allDay ? html`<span class="hy-cal-time">${timeLabel(x.ev.start)}</span>` : nothing}
          ${toneMark(p.tone, 12)}<span class="hy-cal-event-label">${itemName(x.block)}</span>
        </span>
        ${t.length ? html`<span class="hy-cal-event-tags">${t.map((f) => fieldValue(f.value, { ...lookOf(p, f.field), link: undefined }))}</span>` : nothing}
        ${lines(x.block).map((f) => html`<span class="hy-cal-event-field"><span class="hy-cal-event-field-label">${f.label}:</span> ${fieldText(f)}</span>`)}
      </a>`;
    };

    const month = (): TemplateResult => {
      const weekNames = viewDays("week", anchor).map((d) => parseDay(d)!.toLocaleDateString(intlLocale(), { weekday: "short" }));
      return html`<div class="hy-cal-month" role="grid" aria-label=${label}>
        <div class="hy-cal-weekdays" role="row">${weekNames.map((n) => html`<span role="columnheader">${n}</span>`)}</div>
        <div class="hy-cal-cells">
          ${days.map((d) => {
            const evs = onDay(d);
            const open = this.expanded.has(d);
            const cls = ["hy-cal-cell", !inMonth(d) ? "hy-cal-out" : "", d === today ? "hy-cal-today" : "", this.over === d ? "hy-drop-over" : ""];
            return html`<div role="gridcell" class=${cls.filter(Boolean).join(" ")} data-day=${d}
              @dragover=${(e: DragEvent) => this.dragOver(e, d)} @dragenter=${(e: DragEvent) => this.dragOver(e, d)} @drop=${(e: DragEvent) => this.dropOn(e, d)}>
              <span class="hy-cal-daynum">${dayNum(d)}</span>
              ${evs.map((x, i) => (i < LIMIT || open ? monthEvent(x, d) : nothing))}
              ${evs.length > LIMIT && !open
                ? html`<button type="button" class="hy-cal-more" @click=${() => ((this.expanded = new Set([...this.expanded, d])), this.requestUpdate())}>${t("moreCount", evs.length - LIMIT)}</button>`
                : nothing}
            </div>`;
          })}
        </div>
      </div>`;
    };

    const week = (): TemplateResult => html`<div class="hy-cal-week" style=${styleMap({ "--hy-cal-days": String(days.length) })}>
      <div class="hy-cal-week-head">
        <span class="hy-cal-gutter"></span>
        ${days.map((d) => html`<span class="hy-cal-colhead ${d === today ? "hy-cal-today" : ""}">${parseDay(d)!.toLocaleDateString(intlLocale(), { weekday: "short" })} <b>${dayNum(d)}</b></span>`)}
      </div>
      <div class="hy-cal-allday">
        <span class="hy-cal-gutter">${t("allDay")}</span>
        ${days.map(
          (d) => html`<div class="hy-cal-allday-cell ${this.over === `a${d}` ? "hy-drop-over" : ""}"
            @dragover=${(e: DragEvent) => this.dragOver(e, `a${d}`)} @drop=${(e: DragEvent) => this.dropOn(e, d)}>
            ${onDay(d, true).map(
              (x) => html`<a href=${ifDefined(href(x.block))} class=${evClass(x)} data-hy-block=${x.block.id} draggable=${draggable(x.block)}
                @click=${(e: MouseEvent) => open(e, x.block)} @dragstart=${(e: DragEvent) => this.dragStart(e, x, d, false)} @dragend=${() => this.dragEnd()}
                >${toneMark(blockProps(x.block).tone, 12)}${itemName(x.block)}</a>`,
            )}
          </div>`,
        )}
      </div>
      <div class="hy-cal-scroll">
        <div class="hy-cal-hours">${hours.map((h) => html`<span class="hy-cal-hour" style=${styleMap({ height: `${HOUR}px` })}>${String(h).padStart(2, "0")}:00</span>`)}</div>
        ${days.map(
          (d) => html`<div class="hy-cal-daycol ${d === today ? "hy-cal-today" : ""} ${this.over === `t${d}` ? "hy-drop-over" : ""}"
            style=${styleMap({ height: `${24 * HOUR}px` })} data-day=${d}
            @dragover=${(e: DragEvent) => this.dragOver(e, `t${d}`)} @drop=${(e: DragEvent) => this.dropOn(e, d, pointerMinutes(e))}>
            ${onDay(d, false).map(
              (x) => html`<a href=${ifDefined(href(x.block))} class=${evClass(x, ["hy-cal-event--block"])} style=${styleMap(timedStyle(x, d))}
                data-hy-block=${x.block.id} draggable=${draggable(x.block)}
                @click=${(e: MouseEvent) => open(e, x.block)} @dragstart=${(e: DragEvent) => this.dragStart(e, x, d, true)} @dragend=${() => this.dragEnd()}>
                <span class="hy-cal-time">${timeLabel(x.ev.start)}</span>
                ${toneMark(blockProps(x.block).tone, 12)}<span class="hy-cal-event-label">${itemName(x.block)}</span>
              </a>`,
            )}
          </div>`,
        )}
      </div>
    </div>`;

    return html`<div class="hy-calendar" data-view=${mode}>
      <div class="hy-cal-head">
        <div class="hy-cal-nav">
          <button type="button" class="hy-icon-button" aria-label=${t("previous")} ?disabled=${!prev && !period} @click=${() => step(-1)}>${icon("chevron-left")}</button>
          ${period ? html`<button type="button" class="hy-act" @click=${() => go(mode, today)}>${t("today")}</button>` : nothing}
          <button type="button" class="hy-icon-button" aria-label=${msg("next")} ?disabled=${!next && !period} @click=${() => step(1)}>${icon("chevron-right")}</button>
          <h2 class="hy-cal-title">${label}</h2>
          ${period ? html`<span class="hy-visually-hidden">${formCaption(period)}</span>` : nothing}
        </div>
        ${views.length
          ? html`<div class="hy-segmented" role="group" aria-label=${t("view")}>
              ${views.map(
                (c) => html`<button type="button" aria-pressed=${c.value === mode ? "true" : "false"} @click=${() => c.value !== mode && go(c.value, anchor)}>${c.label}</button>`,
              )}
            </div>`
          : nothing}
        ${searchInput
          ? html`<label class="hyc-search">${icon("search", 14)}<input type="search" .value=${live(this.typing.shown("q", String(initialValue(searchInput))))}
              placeholder=${searchInput.label} aria-label=${searchInput.label} @input=${search}
              @focus=${() => this.typing.focus("q")} @blur=${() => this.typing.blur("q")} /></label>`
          : nothing}
      </div>
      ${sourceChips()}
      ${mode === "month" ? month() : week()}
    </div>`;
  }
}

/**
 * The top and height of a timed event in the time grid of day d, by the
 * wall clock of the app's time zone, cut at the day's edges. On a DST day
 * the grid still has 24 hours: an hour the zone repeats shares its row, and
 * an hour it skips stays empty.
 */
export function timedPlace(ev: CalEvent, d: Day): { top: number; height: number } {
  const dayStart = instantAt(d, 0);
  const dayEnd = instantAt(addDays(d, 1), 0);
  const a = Math.max(ev.start, dayStart);
  const b = Math.min(ev.end, dayEnd);
  const from = a === dayStart ? 0 : minutesAt(a);
  let to = b === dayEnd ? 1440 : minutesAt(b);
  if (to < from) to = Math.min(1440, from + (b - a) / 60_000);
  return { top: (from / 60) * HOUR, height: Math.max(18, ((to - from) / 60) * HOUR) };
}

function timedStyle(x: Item, d: Day): Record<string, string> {
  const p = timedPlace(x.ev, d);
  return { top: `${p.top}px`, height: `${p.height}px` };
}

/** Minutes past midnight at the pointer in a day column. */
function pointerMinutes(e: DragEvent): number {
  const el = e.currentTarget as HTMLElement;
  return ((e.clientY - el.getBoundingClientRect().top) / HOUR) * 60;
}

if (!customElements.get("hyc-calendar")) customElements.define("hyc-calendar", HycCalendar);

/**
 * Registers the `halyard-components.calendar@1` lens (vocabulary 11.2): a month, week or day
 * grid of the page's bars. The period controls are the server's page
 * actions: the query form with `view` and `anchor` drives Today and the
 * view switch, and the navigation actions to this page with another
 * anchor are Previous and Next. A text input of the period form is the
 * search box. A query form with one multichoice input is the sources,
 * drawn as coloured toggle chips; when the input is named `hide`, its
 * value lists the hidden sources. A bar with a `drag` action moves by
 * dragging it to another day, or in week and day view to another time;
 * the drop fills `start` and `end`.
 */
export function registerCalendar(r: Renderers): void {
  r.lens(
    T.calendar,
    decodeCalendarV1,
    (it) => {
      const view = viewOf(it.host);
      const { root: body, lead } = splitLead(view, it.root);
      const { root, forms } = splitForms(view, body, (f) => isPeriodForm(f) || isSourceForm(f));
      const content = tabbedBody(view, root, (node) => {
        // Calendar children are flat. Baseline entries have no date to place on the grid.
        const events = node.children.flatMap((n) => n.block?.type === T.record ? [n.block] : []);
        const entries = node.children.filter((n) => n.block?.type === T.entry);
        return html`<hyc-calendar .view=${view} .blocks=${events}></hyc-calendar>
          ${entries.length ? view.tree(entries) : nothing}`;
      });
      return lensFrame(view, T.calendar, html`${lead}${forms}${content}`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.calendar, page) },
  );
}

declare global {
  interface HTMLElementTagNameMap {
    "hyc-calendar": HycCalendar;
  }
}
