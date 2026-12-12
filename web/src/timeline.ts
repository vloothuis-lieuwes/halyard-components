import { type Action, type Block, type Markup, type TreeNode } from "@sourcehaven/halyard";
import { itemName } from "./names";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, svg, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { anchorOf, dayOf } from "./calendar";
import { claimedActions, isPeriodStep } from "./claims";
import { applyQuery, formCaption, isPeriodForm, pageForms } from "./forms";
import { toolbarForms } from "./filters";
import { tabbedBody } from "./tabs-view";
import { drawBlock, splitLead } from "./draw";
import { decorations, decorClasses } from "./decor";
import { colorClass, fieldText } from "./format";
import { icon, lensFrame, markupHead, toneMark } from "./ui";
import { gestureOf, viewOf, type ViewContext } from "./view";
import { actionDrag, barMarkers, barPlan, blockPeriod, blockProps, CHECK_OK, checkLens, decodeTimelineV1, markupPeriod, markupProps, parseTime, T, type DragMode, type Period, type PlacedMarker } from "./vocab";
import { intlLocale, t } from "./i18n";
import { msg } from "@sourcehaven/halyard/lit";

const DAY = 864e5;
const ROW = 32;
const ZOOMS = [8, 16, 28, 48];

/** The key of a timeline row, so a frame that adds a row does not move another row's element. */
function rowKey(r: Row): string {
  return r.kind === "group" ? `g:${r.markup.id}` : `b:${r.block.id}`;
}

type Row =
  | { kind: "group"; markup: Markup; span: Period | null; depth: number }
  | { kind: "bar"; block: Block; span: Period; plan: Period | null; markers: PlacedMarker[]; depth: number }
  | { kind: "entry"; block: Block; depth: number };
type BarRow = Extract<Row, { kind: "bar" }>;

/** The rows of a timeline in page order: groups, bars, and entries (a label without a bar). */
function rowsOf(root: TreeNode): Row[] {
  const out: Row[] = [];
  const walk = (n: TreeNode, depth: number): void => {
    for (const c of n.children) {
      if (c.markup) {
        out.push({ kind: "group", markup: c.markup, span: markupPeriod(c.markup), depth });
        walk(c, depth + 1);
      } else if (c.block) {
        const span = c.block.type === T.record ? blockPeriod(c.block) : null;
        out.push(span ? { kind: "bar", block: c.block, span, plan: barPlan(c.block), markers: barMarkers(c.block), depth } : { kind: "entry", block: c.block, depth });
      }
    }
  };
  walk(root, 0);
  return out;
}

/* A timeline row is a label and a bar on a shared grid, not one box, so a decoration colours the row's label only. */
const labelDecor = (r: Row): string[] =>
  decorClasses(r.kind === "group" ? decorations("markup", r.markup.kind, r.markup.decor) : decorations("block", r.block.type, r.block.decor));

const ms = (s: string): number => parseTime(s) ?? 0;
const endMs = (s: Period): number => ms(s.end) + (s.dateOnly ? DAY : 0);
const floorDay = (t: number): number => Math.floor(t / DAY) * DAY;
const iso = (t: number, dateOnly: boolean): string => (dateOnly ? new Date(t).toISOString().slice(0, 10) : new Date(t).toISOString());

/** Returns s moved (mode move) or resized (start, end) by delta days; an end never passes the other. */
export function shifted(s: Period, mode: DragMode, delta: number): Period {
  if (!delta) return s;
  const move = (v: string): string => iso(ms(v) + delta * DAY, s.dateOnly);
  if (mode === "move") return { ...s, start: move(s.start), end: move(s.end) };
  if (mode === "start") return ms(move(s.start)) <= ms(s.end) ? { ...s, start: move(s.start) } : { ...s, start: s.end };
  return ms(move(s.end)) >= ms(s.start) ? { ...s, end: move(s.end) } : { ...s, end: s.start };
}

/** The drag actions of block id by mode, the first of each mode. */
function dragActions(view: ViewContext, id: string): Map<DragMode, Action> {
  const out = new Map<DragMode, Action>();
  for (const a of view.resolver.blockActions(id)) {
    if (gestureOf(a) !== "drag") continue;
    const f = actionDrag(a);
    if (f && !out.has(f.mode)) out.set(f.mode, a);
  }
  return out;
}

/** A marker's text for hover and assistive technology: its label and date. */
function markerText(m: PlacedMarker): string {
  return `${m.label || t("marker")}: ${m.at}`;
}

/**
 * The state of one timeline screen: zoom and the bar being dragged. Light
 * DOM, so the stylesheet applies; the lens hands it the view on every
 * draw and it keeps its state while the screen redraws.
 */
export class HycTimeline extends LitElement {
  static override properties = { view: { attribute: false }, root: { attribute: false } };
  declare view: ViewContext;
  declare root: TreeNode;
  zoom = 2;
  drag = { id: "", mode: "move" as DragMode, x0: 0, delta: 0 };

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  private get dayW(): number {
    return ZOOMS[this.zoom] ?? 28;
  }

  private shown(r: BarRow): Period {
    return this.drag.id === r.block.id ? shifted(r.span, this.drag.mode, this.drag.delta) : r.span;
  }

  private focusBar(id: string): void {
    [...this.querySelectorAll<HTMLElement>("[data-hy-bar]")].find((el) => el.dataset["hyBar"] === id)?.focus();
  }

  private down(e: PointerEvent, b: Block, mode: DragMode): void {
    const view = this.view;
    view.select(b.id);
    if (!dragActions(view, b.id).has(mode) || view.busy(b.id)) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.drag = { id: b.id, mode, x0: e.clientX, delta: 0 };
    this.requestUpdate();
  }

  private move(e: PointerEvent): void {
    if (!this.drag.id) return;
    const delta = Math.round((e.clientX - this.drag.x0) / this.dayW);
    if (delta === this.drag.delta) return;
    this.drag = { ...this.drag, delta };
    this.requestUpdate();
  }

  /** Ends a drag without a change: the pointer was cancelled or its capture lost. */
  private cancel(): void {
    if (!this.drag.id) return;
    this.drag = { id: "", mode: "move", x0: 0, delta: 0 };
    this.requestUpdate();
  }

  private up(r: BarRow): void {
    if (this.drag.id !== r.block.id) return;
    const { mode, delta } = this.drag;
    const span = shifted(r.span, mode, delta);
    this.drag = { id: "", mode: "move", x0: 0, delta: 0 };
    this.requestUpdate();
    this.focusBar(r.block.id);
    const action = dragActions(this.view, r.block.id).get(mode);
    if (!delta || action?.kind !== "submit") return;
    void this.view.submit(action, { subject: r.block.id, values: { start: span.start, end: span.end } });
  }

  protected override render(): TemplateResult | typeof nothing {
    const view = this.view;
    if (!view) return nothing;
    const rows = rowsOf(this.root);
    const dayW = this.dayW;
    /* The axis covers the spans, the plans and the markers (vocabulary 2). */
    const spans = rows.flatMap((r) => (r.kind === "entry" || !r.span ? [] : r.kind === "bar" && r.plan ? [r.span, r.plan] : [r.span]));
    const marks = rows.flatMap((r) => (r.kind === "bar" ? r.markers.map((m) => m.ms) : []));
    const range = spans.length
      ? (() => {
          const lo = floorDay(Math.min(...spans.map((s) => ms(s.start)), ...marks)) - DAY;
          const hi = floorDay(Math.max(...spans.map(endMs), ...marks)) + 2 * DAY;
          return { lo, days: Math.max(1, Math.round((hi - lo) / DAY)) };
        })()
      : { lo: floorDay(Date.now()), days: 14 };
    const x = (t: number): number => ((t - range.lo) / DAY) * dayW;
    const width = range.days * dayW;
    const height = rows.length * ROW;
    const days = Array.from({ length: range.days }, (_, i) => {
      const d = new Date(range.lo + i * DAY);
      const date = d.getUTCDate();
      return {
        label: dayW >= 20 || d.getUTCDay() === 1 ? String(date) : "",
        month: date === 1 || i === 0 ? d.toLocaleString(intlLocale(), { month: "short", timeZone: "UTC" }) : "",
        weekend: d.getUTCDay() === 0 || d.getUTCDay() === 6,
      };
    });
    const rowIndex = new Map(rows.flatMap((r, i) => (r.kind === "bar" ? [[r.block.id, i] as const] : [])));
    const arrows = (view.page.links ?? []).flatMap((l) => {
      if (l.kind !== T.depends) return [];
      const fi = rowIndex.get(l.from);
      const ti = rowIndex.get(l.to);
      if (fi === undefined || ti === undefined) return [];
      const x1 = x(endMs(this.shown(rows[fi] as BarRow)));
      const x2 = x(ms(this.shown(rows[ti] as BarRow).start));
      const y1 = fi * ROW + ROW / 2;
      const y2 = ti * ROW + ROW / 2;
      const mid = x1 + 8;
      const d = x2 - 8 > x1 ? `M${x1},${y1} H${mid} V${y2} H${x2}` : `M${x1},${y1} H${mid} V${(y1 + y2) / 2} H${x2 - 8} V${y2} H${x2}`;
      return [{ id: l.id, d }];
    });
    const selected = view.selected;
    const selectedBar = rows.find((r): r is Exclude<Row, { kind: "group" }> => r.kind !== "group" && r.block.id === selected);
    const todayX = x(floorDay(Date.now()));
    const showToday = todayX >= 0 && todayX <= width;
    /* Period controls are the server's page actions, as on the calendar: same-page links step the period, the period form jumps to today. */
    const actions = view.resolver.pageActions();
    const forms = pageForms(view.resolver, view.resolver.root);
    const period = forms.find(isPeriodForm);
    const navs = actions.filter((a) => isPeriodStep(a, view.page, forms));
    const here = anchorOf(view.page.path);
    const prev = navs.find((a) => anchorOf(a.to!) && anchorOf(a.to!) < here) ?? (here ? null : (navs[0] ?? null));
    const next = navs.find((a) => a !== prev && anchorOf(a.to!) > here) ?? (here ? null : (navs.find((a) => a !== prev) ?? null));
    const modeIn = period?.fields.find((i) => i.name === "view");
    const mode = new URLSearchParams(view.page.path.split("?")[1] ?? "").get("view") ?? String(modeIn?.value ?? "");
    const go = (viewName: string, a: string): void => {
      if (period) applyQuery(view, period, { view: viewName, anchor: a });
    };
    const periodTools =
      prev || next || period
        ? html`<div class="hy-tl-period" role="group" aria-label=${t("period")}>
            ${period ? html`<span class="hy-visually-hidden">${formCaption(period)}</span>` : nothing}
            <button type="button" class="hy-icon-button" aria-label=${t("previous")} ?disabled=${!prev} @click=${() => prev && view.run(prev)}>${icon("chevron-left")}</button>
            ${period ? html`<button type="button" class="hy-act hy-act--small" @click=${() => go(mode, dayOf(new Date()))}>${t("today")}</button>` : nothing}
            <button type="button" class="hy-icon-button" aria-label=${msg("next")} ?disabled=${!next} @click=${() => next && view.run(next)}>${icon("chevron-right")}</button>
            ${modeIn?.choices.length
              ? html`<div class="hy-segmented" role="group" aria-label=${t("scale")}>
                  ${modeIn.choices.map(
                    (c) => html`<button type="button" aria-pressed=${c.value === mode ? "true" : "false"} @click=${() => c.value !== mode && go(c.value, here || dayOf(new Date()))}>${c.label}</button>`,
                  )}
                </div>`
              : nothing}
          </div>`
        : nothing;
    const zoomTo = (z: number): void => {
      this.zoom = z;
      this.requestUpdate();
    };

    const label = (r: Row): TemplateResult => {
      const cls = ["hy-tl-label", `hy-tl-label--${r.kind}`, ...labelDecor(r), r.kind !== "group" && selected === r.block.id ? "hy-selected" : ""];
      let body: TemplateResult;
      if (r.kind === "group") body = markupHead(view, r.markup, { level: 3 });
      else if (r.kind === "bar") {
        const p = blockProps(r.block);
        body = html`<span class="hy-tl-name" @click=${() => this.focusBar(r.block.id)}>
          ${p.tone === "neutral" ? html`<span class="hy-tone-dot hy-tone--${p.tone}" aria-hidden="true"></span>` : toneMark(p.tone, 12)}
          ${p.key ? html`<span class="hy-key">${p.key}</span>` : nothing}
          ${itemName(r.block)}
        </span>`;
      } else {
        body = html`<span class="hy-tl-name hy-tl-entry" tabindex="0" data-hy-block=${r.block.id} @focus=${() => view.select(r.block.id)}>${itemName(r.block)}</span>`;
      }
      return html`<div class=${cls.filter(Boolean).join(" ")} style=${styleMap({ paddingLeft: `${r.depth * 14 + 6}px` })}>${body}</div>`;
    };

    const bar = (r: BarRow, i: number): TemplateResult => {
      const b = r.block;
      const p = blockProps(b);
      const acts = dragActions(view, b.id);
      const s = this.shown(r);
      const left = x(ms(s.start));
      const width = Math.max(6, x(endMs(s)) - left);
      /* The plan stays put during a drag; the overrun follows the shown span. */
      const plan = r.plan;
      const before = plan ? Math.round((ms(plan.start) - ms(s.start)) / DAY) : 0;
      const after = plan ? Math.round((endMs(s) - endMs(plan)) / DAY) : 0;
      const overrun: { side: string; left: number; width: number }[] = [];
      if (plan) {
        const pl = Math.min(Math.max(x(ms(plan.start)) - left, 0), width);
        const pr = Math.min(Math.max(x(endMs(plan)) - left, 0), width);
        if (pl > 0) overrun.push({ side: "start", left: 0, width: pl });
        if (pr < width) overrun.push({ side: "end", left: pr, width: width - pr });
      }
      const tip = [
        itemName(b),
        `${s.start} – ${s.end}`,
        ...(plan ? [t("planned", plan.start, plan.end)] : []),
        ...(before > 0 ? [t("startsBeforePlan", String(before))] : []),
        ...(after > 0 ? [t("endsAfterPlan", String(after))] : []),
        ...r.markers.map(markerText),
        ...p.fields.filter((f) => f.value).map((f) => `${f.label}: ${fieldText(f)}`),
      ].join("\n");
      const cls = [
        "hy-tl-bar",
        `hy-tone--${p.tone}`,
        colorClass(p.color),
        selected === b.id ? "hy-selected" : "",
        acts.has("move") ? "hy-tl-movable" : "",
        this.drag.id === b.id ? "hy-tl-dragging" : "",
        view.busy(b.id) ? "hy-busy" : "",
      ];
      const grip = (mode: DragMode): TemplateResult | typeof nothing =>
        acts.has(mode)
          ? html`<div class="hy-tl-grip hy-tl-grip--${mode}"
              @pointerdown=${(e: PointerEvent) => this.down(e, b, mode)}
              @pointerup=${(e: PointerEvent) => (e.stopPropagation(), this.up(r))}
              @pointercancel=${() => this.cancel()}></div>`
          : nothing;
      return html`<div class=${cls.filter(Boolean).join(" ")} tabindex="0" role="button" data-hy-block=${b.id} data-hy-bar=${b.id}
        aria-label=${t("barSpan", itemName(b), s.start, s.end)} title=${tip}
        style=${styleMap({ top: `${i * ROW + 6}px`, left: `${left}px`, width: `${width}px` })}
        @focus=${() => view.select(b.id)}
        @pointerdown=${(e: PointerEvent) => this.down(e, b, "move")}
        @pointerup=${() => this.up(r)}
        @pointercancel=${() => this.cancel()}
        @lostpointercapture=${() => queueMicrotask(() => this.cancel())}>
        <div class="hy-tl-fill" style=${styleMap({ width: `${(r.span.progress ?? 0) * 100}%` })}></div>
        ${overrun.map((o) => html`<div class="hy-tl-overrun hy-tl-overrun--${o.side}" style=${styleMap({ left: `${o.left}px`, width: `${o.width}px` })}></div>`)}
        <span class="hy-tl-bar-label">${toneMark(p.tone, 12)}${itemName(b)}</span>
        ${grip("start")}${grip("end")}
      </div>`;
    };

    /* The plan sits behind the bar, the markers over the row (vocabulary 2). */
    const planned = (r: BarRow, i: number): TemplateResult | typeof nothing => {
      if (!r.plan) return nothing;
      const left = x(ms(r.plan.start));
      return html`<div class="hy-tl-plan" data-hy-plan=${r.block.id} aria-hidden="true"
        style=${styleMap({ top: `${i * ROW + 3}px`, left: `${left}px`, width: `${Math.max(2, x(endMs(r.plan)) - left)}px` })}></div>`;
    };
    const markers = (r: BarRow, i: number): TemplateResult[] =>
      r.markers.map(
        (m) => html`<div class="hy-tl-marker hy-tone--${m.tone}" data-hy-marker=${r.block.id} role="img" aria-label=${markerText(m)} title=${markerText(m)}
          style=${styleMap({ top: `${i * ROW + 1}px`, left: `${x(m.ms)}px` })}>${m.tone === "neutral" ? html`<span class="hy-tl-flag"></span>` : html`<span class="hy-tl-flag hy-tl-flag--icon">${toneMark(m.tone, 11)}</span>`}</div>`,
      );

    const summary = (m: Markup, span: Period, i: number): TemplateResult => {
      const left = x(ms(span.start));
      return html`<div class="hy-tl-summary hy-tone--${markupProps(m).tone}" data-hy-summary=${m.id}
        style=${styleMap({ top: `${i * ROW + ROW / 2 - 5}px`, left: `${left}px`, width: `${Math.max(4, x(endMs(span)) - left)}px` })}
        title=${`${itemName(m)}: ${span.start} – ${span.end}`}>
        <div class="hy-tl-fill" style=${styleMap({ width: `${(span.progress ?? 0) * 100}%` })}></div>
      </div>`;
    };

    return html`<div class="hy-timeline">
      <div class="hy-tl-tools">
        ${periodTools}
        <div class="hy-tl-zoom" role="group" aria-label=${t("zoom")}>
        <button type="button" class="hy-act hy-act--small" ?disabled=${this.zoom === 0} @click=${() => zoomTo(this.zoom - 1)}>${t("zoomOut")}</button>
        <button type="button" class="hy-act hy-act--small" ?disabled=${this.zoom === ZOOMS.length - 1} @click=${() => zoomTo(this.zoom + 1)}>${t("zoomIn")}</button>
        </div>
      </div>
      <div class="hy-tl-scroll" @pointermove=${(e: PointerEvent) => this.move(e)}>
        <div class="hy-tl-grid" style=${styleMap({ "--hy-tl-row": `${ROW}px`, "--hy-tl-day": `${dayW}px` })}>
          <div class="hy-tl-corner"></div>
          <div class="hy-tl-head" style=${styleMap({ width: `${width}px` })} aria-hidden="true">
            ${days.map((d) => html`<div class="hy-tl-day ${d.weekend ? "hy-tl-weekend" : ""}"><span class="hy-tl-month">${d.month}</span><span>${d.label}</span></div>`)}
          </div>
          <div class="hy-tl-labels">${repeat(rows, rowKey, (r) => label(r))}</div>
          <div class="hy-tl-canvas" style=${styleMap({ width: `${width}px`, height: `${height}px` })}>
            <svg class="hy-tl-arrows" width=${width} height=${height} aria-hidden="true">
              <defs>
                <marker id="hy-arrowhead" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" /></marker>
              </defs>
              ${arrows.map((a) => svg`<path d=${a.d} marker-end="url(#hy-arrowhead)" data-link=${a.id} />`)}
            </svg>
            ${showToday ? html`<div class="hy-tl-today" style=${styleMap({ left: `${todayX}px` })} aria-hidden="true"></div>` : nothing}
            ${repeat(rows, rowKey, (r, i) => (r.kind === "bar" ? planned(r, i) : nothing))}
            ${repeat(rows, rowKey, (r, i) => (r.kind === "group" && r.span ? summary(r.markup, r.span, i) : r.kind === "bar" ? bar(r, i) : nothing))}
            ${rows.flatMap((r, i) => (r.kind === "bar" ? markers(r, i) : []))}
          </div>
        </div>
      </div>
      ${selectedBar
        ? html`<aside class="hy-tl-detail" aria-label=${t("selectedBar")}>${drawBlock(view, selectedBar.block)}</aside>`
        : nothing}
    </div>`;
  }
}

if (!customElements.get("hyc-timeline")) customElements.define("hyc-timeline", HycTimeline);

/**
 * Registers the `halyard-components.timeline@1` lens: bars on a time axis, group summary bars
 * and `halyard-components.depends@1` arrows. Bars with a drag action move and resize by day;
 * the drop submits `start` and `end`. An `halyard.entry@1` gets a row with its
 * label and no bar. The period form is the period controls; other query
 * forms are the table's toolbar above the timeline.
 */
export function registerTimeline(r: Renderers): void {
  r.lens(
    T.timeline,
    decodeTimelineV1,
    (it) => {
      const view = viewOf(it.host);
      const { root: body, lead } = splitLead(view, it.root);
      const { root, head } = toolbarForms(view, body, isPeriodForm);
      return lensFrame(view, T.timeline, html`${lead}${head}${tabbedBody(view, root, (node) => html`<hyc-timeline .view=${view} .root=${node}></hyc-timeline>`)}`);
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.timeline, page) },
  );
}

declare global {
  interface HTMLElementTagNameMap {
    "hyc-timeline": HycTimeline;
  }
}
