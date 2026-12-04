<script setup lang="ts">
import { colorClass } from "../format";
import { canonical, nameOf, type Action, type Block } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { plainClick } from "../app";
import {
  addDays,
  anchorOf,
  covers,
  dayOf,
  daysBetween,
  parseDay,
  periodLabel,
  shiftIso,
  stepAnchor,
  timeLabel,
  toEvent,
  viewDays,
  type CalEvent,
  type Day,
} from "../calendar";
import { isPeriodForm, isSamePageNav } from "../claims";
import { firstNavigation, gestureOf, useView } from "../context";
import { actionDrag, blockProps, decodeCalendarV1, T } from "../vocab";
import FieldValue from "./FieldValue.vue";
import HyIcon from "./HyIcon.vue";

/**
 * The `calendar@1` lens (vocabulary 11.2): a month, week or day grid of the
 * page's bars. The period controls are the server's page actions: the
 * query form with `view` and `anchor` drives Today and the view switch,
 * and the navigation actions to this page with another anchor are
 * Previous and Next. A bar with a `drag` action moves by dragging it to
 * another day, or in week and day view to another time; the drop fills
 * `start` and `end` and the span optimism shows it at once.
 */
const view = useView();
const props0 = computed(() => decodeCalendarV1(view.page.value.props ?? {}).value);
const mode = computed(() => props0.value.view || "month");
const today = dayOf(new Date());
const anchor = computed<Day>(() => (parseDay(props0.value.anchor) ? props0.value.anchor : today));
const days = computed(() => viewDays(mode.value, anchor.value));
const label = computed(() => periodLabel(mode.value, anchor.value));
const actions = computed(() => view.resolver.value.pageActions());
const period = computed(() => actions.value.find(isPeriodForm));
const navs = computed(() => actions.value.filter((a) => isSamePageNav(a, view.page.value)));
const prev = computed(() => navs.value.find((a) => anchorOf(a.to!) && anchorOf(a.to!) < anchor.value) ?? null);
const next = computed(() => navs.value.find((a) => anchorOf(a.to!) > anchor.value) ?? null);
const views = computed(() => period.value?.form?.find((i) => i.name === "view")?.choices ?? []);

function go(viewName: string, a: Day): void {
  const f = period.value;
  if (!f) return;
  view.run(f, { values: { view: viewName, anchor: a } });
}
function step(dir: number): void {
  const a = dir < 0 ? prev.value : next.value;
  if (a) view.run(a);
  else go(mode.value, stepAnchor(mode.value, anchor.value, dir));
}

interface Item {
  block: Block;
  ev: CalEvent;
}
const items = computed<Item[]>(() =>
  view.page.value.blocks
    .filter((b) => canonical(b.type) === T.bar)
    .flatMap((b) => {
      const s = blockProps(b).span;
      const ev = s ? toEvent(b.id, s.start, s.end) : null;
      return ev ? [{ block: b, ev }] : [];
    }),
);
const onDay = (d: Day, allDay?: boolean): Item[] =>
  items.value.filter((x) => covers(x.ev, d) && (allDay === undefined || x.ev.allDay === allDay)).sort((a, b) => Number(b.ev.allDay) - Number(a.ev.allDay) || a.ev.start - b.ev.start);
const expanded = ref<Set<Day>>(new Set());
const LIMIT = 3;
const weekNames = computed(() => viewDays("week", anchor.value).map((d) => parseDay(d)!.toLocaleDateString(undefined, { weekday: "short" })));

const nav = (b: Block): Action | undefined => firstNavigation(view.resolver.value.blockActions(b.id).filter((a) => a.scope.level === "block"));
const href = (b: Block): string | undefined => {
  const a = nav(b);
  const to = a ? view.resolver.value.fill(a, b.id) : null;
  return to ? view.href(to) : undefined;
};
function open(e: MouseEvent, b: Block): void {
  view.selected.value = b.id;
  const a = nav(b);
  if (!a || !plainClick(e)) return;
  e.preventDefault();
  view.run(a, { subject: b.id });
}

const dragAction = (b: Block): Action | undefined =>
  view.resolver.value.blockActions(b.id).find((a) => gestureOf(a) === "drag" && actionDrag(a)?.mode === "move");
const dragging = ref<{ id: string; grab: Day; offsetMin: number } | null>(null);
const over = ref("");

function dragStart(e: DragEvent, x: Item, d: Day): void {
  if (!dragAction(x.block)) return;
  let offsetMin = 0;
  if (!x.ev.allDay && e.currentTarget instanceof HTMLElement && mode.value !== "month") {
    const r = e.currentTarget.getBoundingClientRect();
    offsetMin = ((e.clientY - r.top) / HOUR) * 60;
  }
  dragging.value = { id: x.block.id, grab: d, offsetMin };
  e.dataTransfer?.setData("text/plain", x.block.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
}
function dragOver(e: DragEvent, key: string): void {
  if (!dragging.value) return;
  e.preventDefault();
  over.value = key;
}
function dropOn(e: DragEvent, d: Day, minutes?: number): void {
  const g = dragging.value;
  dragging.value = null;
  over.value = "";
  if (!g) return;
  e.preventDefault();
  const x = items.value.find((i) => i.block.id === g.id);
  const a = x && dragAction(x.block);
  const s = x && blockProps(x.block).span;
  if (!x || !a || !s) return;
  const dd = daysBetween(g.grab, d);
  let ms = 0;
  if (minutes !== undefined && !x.ev.allDay) {
    const startLocal = new Date(x.ev.start);
    const was = startLocal.getHours() * 60 + startLocal.getMinutes();
    const target = Math.round((minutes - g.offsetMin) / 15) * 15;
    ms = (target - was) * 60_000;
  }
  if (dd === 0 && ms === 0) return;
  view.run(a, { subject: x.block.id, values: { start: shiftIso(s.start, dd, ms), end: shiftIso(s.end, dd, ms) } });
}

/* Fields of an event card: those with a colour are tags; the rest are lines, except dates, which the grid already shows. */
const tags = (b: Block) => {
  const p = blockProps(b);
  return p.fields.filter((f) => f.value && f.field && p.colors[f.field]);
};
const lines = (b: Block) => {
  const p = blockProps(b);
  return p.fields.filter((f) => f.value && !(f.field && p.colors[f.field]) && !/^\d{4}-\d{2}-\d{2}/.test(f.value)).slice(0, 2);
};

const HOUR = 44;
const hours = Array.from({ length: 24 }, (_, i) => i);
function timedStyle(x: Item, d: Day): Record<string, string> {
  const dayStart = parseDay(d)!.getTime();
  const a = Math.max(x.ev.start, dayStart);
  const b = Math.min(x.ev.end, dayStart + 86_400_000);
  const top = ((a - dayStart) / 3_600_000) * HOUR;
  const h = Math.max(18, ((b - a) / 3_600_000) * HOUR);
  return { top: `${top}px`, height: `${h}px` };
}
function minutesAt(e: DragEvent): number {
  const el = e.currentTarget as HTMLElement;
  return ((e.clientY - el.getBoundingClientRect().top) / HOUR) * 60;
}
const scroller = ref<HTMLElement | null>(null);
const setScroll = (el: unknown): void => {
  if (el instanceof HTMLElement && !scroller.value) {
    scroller.value = el;
    el.scrollTop = 7 * HOUR;
  }
};
const dayNum = (d: Day): number => parseDay(d)!.getDate();
const inMonth = (d: Day): boolean => mode.value !== "month" || d.slice(0, 7) === anchor.value.slice(0, 7);
const continues = (x: Item, d: Day): boolean => x.ev.allDay && x.ev.first < d && addDays(d, 0) !== x.ev.first;
</script>

<template>
  <div class="hy-lens hy-calendar" :data-view="mode">
    <div class="hy-cal-head">
      <div class="hy-cal-nav">
        <button type="button" class="hy-icon-button" aria-label="Previous" :disabled="!prev && !period" @click="step(-1)">
          <HyIcon name="chevron-left" />
        </button>
        <button v-if="period" type="button" class="hy-act" @click="go(mode, today)">Today</button>
        <button type="button" class="hy-icon-button" aria-label="Next" :disabled="!next && !period" @click="step(1)">
          <HyIcon name="chevron-right" />
        </button>
        <h2 class="hy-cal-title">{{ label }}</h2>
      </div>
      <div v-if="views.length" class="hy-segmented" role="group" aria-label="View">
        <button
          v-for="c in views"
          :key="c.value"
          type="button"
          :aria-pressed="c.value === mode"
          @click="c.value !== mode && go(c.value, anchor)"
        >
          {{ c.label }}
        </button>
      </div>
    </div>

    <div v-if="mode === 'month'" class="hy-cal-month" role="grid" :aria-label="label">
      <div class="hy-cal-weekdays" role="row">
        <span v-for="n in weekNames" :key="n" role="columnheader">{{ n }}</span>
      </div>
      <div class="hy-cal-cells">
        <div
          v-for="d in days"
          :key="d"
          role="gridcell"
          :class="['hy-cal-cell', { 'hy-cal-out': !inMonth(d), 'hy-cal-today': d === today, 'hy-drop-over': over === d }]"
          :data-day="d"
          @dragover="dragOver($event, d)"
          @dragenter="dragOver($event, d)"
          @drop="dropOn($event, d)"
        >
          <span class="hy-cal-daynum">{{ dayNum(d) }}</span>
          <template v-for="(x, i) in onDay(d)" :key="x.block.id">
            <a
              v-if="i < LIMIT || expanded.has(d)"
              :href="href(x.block)"
              :class="['hy-cal-event', `hy-tone--${blockProps(x.block).tone}`, colorClass(blockProps(x.block).color), { 'hy-cal-event--timed': !x.ev.allDay, 'hy-cal-event--cont': continues(x, d), 'hy-selected': view.selected.value === x.block.id }]"
              :data-hy-block="x.block.id"
              :draggable="!!dragAction(x.block)"
              tabindex="0"
              @click="open($event, x.block)"
              @focus="view.selected.value = x.block.id"
              @dragstart="dragStart($event, x, d)"
              @dragend="dragging = null"
            >
              <span class="hy-cal-event-line">
                <span v-if="!x.ev.allDay" class="hy-cal-time">{{ timeLabel(x.ev.start) }}</span>
                <span class="hy-cal-event-label">{{ nameOf(x.block) }}</span>
              </span>
              <!-- As the SPA's event card: coloured fields as tags, then the other fields as one line each. -->
              <span v-if="tags(x.block).length" class="hy-cal-event-tags">
                <FieldValue v-for="f in tags(x.block)" :key="f.field" :value="f.value" :color="blockProps(x.block).colors[f.field]" />
              </span>
              <span v-for="f in lines(x.block)" :key="f.field || f.label" class="hy-cal-event-field">
                <span class="hy-cal-event-field-label">{{ f.label }}:</span> {{ f.value }}
              </span>
            </a>
          </template>
          <button
            v-if="onDay(d).length > LIMIT && !expanded.has(d)"
            type="button"
            class="hy-cal-more"
            @click="expanded = new Set([...expanded, d])"
          >
            +{{ onDay(d).length - LIMIT }} more
          </button>
        </div>
      </div>
    </div>

    <div v-else class="hy-cal-week" :style="{ '--hy-cal-days': days.length }">
      <div class="hy-cal-week-head">
        <span class="hy-cal-gutter" />
        <span v-for="d in days" :key="d" :class="['hy-cal-colhead', { 'hy-cal-today': d === today }]">
          {{ parseDay(d)!.toLocaleDateString(undefined, { weekday: "short" }) }} <b>{{ dayNum(d) }}</b>
        </span>
      </div>
      <div class="hy-cal-allday">
        <span class="hy-cal-gutter">all-day</span>
        <div
          v-for="d in days"
          :key="d"
          :class="['hy-cal-allday-cell', { 'hy-drop-over': over === `a${d}` }]"
          @dragover="dragOver($event, `a${d}`)"
          @drop="dropOn($event, d)"
        >
          <a
            v-for="x in onDay(d, true)"
            :key="x.block.id"
            :href="href(x.block)"
            :class="['hy-cal-event', `hy-tone--${blockProps(x.block).tone}`, colorClass(blockProps(x.block).color)]"
            :data-hy-block="x.block.id"
            :draggable="!!dragAction(x.block)"
            @click="open($event, x.block)"
            @dragstart="dragStart($event, x, d)"
          >{{ nameOf(x.block) }}</a>
        </div>
      </div>
      <div :ref="setScroll" class="hy-cal-scroll">
        <div class="hy-cal-hours">
          <span v-for="h in hours" :key="h" class="hy-cal-hour" :style="{ height: `${HOUR}px` }">{{ String(h).padStart(2, "0") }}:00</span>
        </div>
        <div
          v-for="d in days"
          :key="d"
          :class="['hy-cal-daycol', { 'hy-cal-today': d === today, 'hy-drop-over': over === `t${d}` }]"
          :style="{ height: `${24 * HOUR}px` }"
          :data-day="d"
          @dragover="dragOver($event, `t${d}`)"
          @drop="dropOn($event, d, minutesAt($event))"
        >
          <a
            v-for="x in onDay(d, false)"
            :key="x.block.id"
            :href="href(x.block)"
            :class="['hy-cal-event', 'hy-cal-event--block', `hy-tone--${blockProps(x.block).tone}`, colorClass(blockProps(x.block).color)]"
            :style="timedStyle(x, d)"
            :data-hy-block="x.block.id"
            :draggable="!!dragAction(x.block)"
            @click="open($event, x.block)"
            @dragstart="dragStart($event, x, d)"
          >
            <span class="hy-cal-time">{{ timeLabel(x.ev.start) }}</span>
            <span class="hy-cal-event-label">{{ nameOf(x.block) }}</span>
          </a>
        </div>
      </div>
    </div>
  </div>
</template>
