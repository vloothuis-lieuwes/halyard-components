<script setup lang="ts">
import { colorClass } from "../format";
import { nameOf, sameType, type Action, type Block, type Markup, type TreeNode } from "@sourcehaven/halyard";
import { computed, reactive, ref } from "vue";
import { gestureOf, useView } from "../context";
import { decorClasses, decorations } from "../decor";
import { actionDrag, blockPeriod, blockProps, markupPeriod, markupProps, parseTime, T, type DragMode, type Period } from "../vocab";
import BlockNode from "./BlockNode.vue";
import MarkupHead from "./MarkupHead.vue";

/**
 * The `timeline@1` lens: bars on a time axis, group summary bars and
 * `depends@1` arrows. Bars with a drag action can be moved and resized. An
 * entry@1 block gets a row with its label and no bar.
 */
const view = useView();

const DAY = 864e5;
const ROW = 32;
const ZOOMS = [8, 16, 28, 48];
const zoom = ref(2);
const dayW = computed(() => ZOOMS[zoom.value] ?? 28);

type Row =
  | { kind: "group"; markup: Markup; span: Period | null; depth: number }
  | { kind: "bar"; block: Block; span: Period; depth: number }
  | { kind: "entry"; block: Block; depth: number };

/* A timeline row is a label and a bar on a shared grid, not one box, so a decoration colours the row's label only. */
const labelDecor = (r: Row): string[] =>
  decorClasses(r.kind === "group" ? decorations("markup", r.markup.kind, r.markup.decor) : decorations("block", r.block.type, r.block.decor));

const rows = computed<Row[]>(() => {
  const out: Row[] = [];
  const walk = (n: TreeNode, depth: number): void => {
    for (const c of n.children) {
      if (c.markup) {
        out.push({ kind: "group", markup: c.markup, span: markupPeriod(c.markup), depth });
        walk(c, depth + 1);
      } else if (c.block) {
        const span = sameType(c.block.type, T.bar) ? blockPeriod(c.block) : null;
        out.push(span ? { kind: "bar", block: c.block, span, depth } : { kind: "entry", block: c.block, depth });
      }
    }
  };
  walk(view.index.value.root, 0);
  return out;
});

const ms = (s: string): number => parseTime(s) ?? 0;
const endMs = (s: Period): number => ms(s.end) + (s.dateOnly ? DAY : 0);
const floorDay = (t: number): number => Math.floor(t / DAY) * DAY;
const iso = (t: number, dateOnly: boolean): string => (dateOnly ? new Date(t).toISOString().slice(0, 10) : new Date(t).toISOString());

const range = computed(() => {
  const spans = rows.value.flatMap((r) => (r.kind !== "entry" && r.span ? [r.span] : []));
  if (!spans.length) {
    const today = floorDay(Date.now());
    return { lo: today, days: 14 };
  }
  const lo = floorDay(Math.min(...spans.map((s) => ms(s.start)))) - DAY;
  const hi = floorDay(Math.max(...spans.map(endMs))) + 2 * DAY;
  return { lo, days: Math.max(1, Math.round((hi - lo) / DAY)) };
});

const x = (t: number): number => ((t - range.value.lo) / DAY) * dayW.value;
const width = computed(() => range.value.days * dayW.value);
const days = computed(() =>
  Array.from({ length: range.value.days }, (_, i) => {
    const d = new Date(range.value.lo + i * DAY);
    const date = d.getUTCDate();
    const label = dayW.value >= 20 || d.getUTCDay() === 1 ? String(date) : "";
    const month = date === 1 || i === 0 ? d.toLocaleString(undefined, { month: "short", timeZone: "UTC" }) : "";
    return { key: d.toISOString(), label, month, weekend: d.getUTCDay() === 0 || d.getUTCDay() === 6 };
  }),
);

const drag = reactive({ id: "", mode: "move" as DragMode, x0: 0, delta: 0 });

function shifted(s: Period, mode: DragMode, delta: number): Period {
  if (!delta) return s;
  const move = (v: string): string => iso(ms(v) + delta * DAY, s.dateOnly);
  if (mode === "move") return { ...s, start: move(s.start), end: move(s.end) };
  if (mode === "start") return ms(move(s.start)) <= ms(s.end) ? { ...s, start: move(s.start) } : { ...s, start: s.end };
  return ms(move(s.end)) >= ms(s.start) ? { ...s, end: move(s.end) } : { ...s, end: s.start };
}

const shown = (r: { block: Block; span: Period }): Period => (drag.id === r.block.id ? shifted(r.span, drag.mode, drag.delta) : r.span);

function dragActions(id: string): Map<DragMode, Action> {
  const out = new Map<DragMode, Action>();
  for (const a of view.resolver.value.blockActions(id)) {
    if (gestureOf(a) !== "drag") continue;
    const f = actionDrag(a);
    if (f && !out.has(f.mode)) out.set(f.mode, a);
  }
  return out;
}

function down(e: PointerEvent, b: Block, mode: DragMode): void {
  view.selected.value = b.id;
  if (!dragActions(b.id).has(mode) || view.busy.value.includes(b.id)) return;
  e.stopPropagation();
  e.preventDefault();
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  Object.assign(drag, { id: b.id, mode, x0: e.clientX, delta: 0 });
}

function move(e: PointerEvent): void {
  if (drag.id) drag.delta = Math.round((e.clientX - drag.x0) / dayW.value);
}

function up(r: { block: Block; span: Period }): void {
  if (drag.id !== r.block.id) return;
  const { mode, delta } = drag;
  const span = shifted(r.span, mode, delta);
  Object.assign(drag, { id: "", delta: 0 });
  (document.querySelector(`[data-hy-bar="${CSS.escape(r.block.id)}"]`) as HTMLElement | null)?.focus();
  const action = dragActions(r.block.id).get(mode);
  if (!delta || !action?.submit) return;
  const values: Record<string, unknown> = {};
  for (const i of action.form ?? []) if (i.value !== undefined) values[i.name] = i.value;
  values["start"] = span.start;
  values["end"] = span.end;
  void view.submit(action, { subject: r.block.id, values });
}

const rowIndex = computed(() => new Map(rows.value.flatMap((r, i) => (r.kind === "bar" ? [[r.block.id, i] as const] : []))));

const arrows = computed(() =>
  (view.page.value.links ?? []).flatMap((l) => {
    if (!sameType(l.kind, T.depends)) return [];
    const fi = rowIndex.value.get(l.from);
    const ti = rowIndex.value.get(l.to);
    if (fi === undefined || ti === undefined) return [];
    const f = rows.value[fi] as Extract<Row, { kind: "bar" }>;
    const t = rows.value[ti] as Extract<Row, { kind: "bar" }>;
    const x1 = x(endMs(shown(f)));
    const x2 = x(ms(shown(t).start));
    const y1 = fi * ROW + ROW / 2;
    const y2 = ti * ROW + ROW / 2;
    const mid = x1 + 8;
    const d = x2 - 8 > x1 ? `M${x1},${y1} H${mid} V${y2} H${x2}` : `M${x1},${y1} H${mid} V${(y1 + y2) / 2} H${x2 - 8} V${y2} H${x2}`;
    return [{ id: l.id, d }];
  }),
);

const selectedBar = computed(() => {
  const r = rows.value.find((r) => r.kind !== "group" && r.block.id === view.selected.value);
  return r && r.kind !== "group" ? r.block : null;
});

const tip = (r: { block: Block; span: Period }): string => {
  const s = shown(r);
  const lines = [nameOf(r.block), `${s.start} – ${s.end}`];
  for (const f of blockProps(r.block).fields) if (f.value) lines.push(`${f.label}: ${f.value}`);
  return lines.join("\n");
};

function focusBar(id: string): void {
  (document.querySelector(`[data-hy-bar="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus();
}
</script>

<template>
  <div class="hy-lens hy-timeline">
    <div class="hy-tl-tools" role="group" aria-label="Zoom">
      <button type="button" class="hy-act hy-act--small" :disabled="zoom === 0" @click="zoom--">Zoom out</button>
      <button type="button" class="hy-act hy-act--small" :disabled="zoom === ZOOMS.length - 1" @click="zoom++">Zoom in</button>
    </div>
    <div class="hy-tl-scroll" @pointermove="move">
      <div class="hy-tl-grid" :style="{ '--hy-tl-row': `${ROW}px`, '--hy-tl-day': `${dayW}px` }">
        <div class="hy-tl-corner" />
        <div class="hy-tl-head" :style="{ width: `${width}px` }" aria-hidden="true">
          <div v-for="d in days" :key="d.key" :class="['hy-tl-day', { 'hy-tl-weekend': d.weekend }]">
            <span class="hy-tl-month">{{ d.month }}</span><span>{{ d.label }}</span>
          </div>
        </div>
        <div class="hy-tl-labels">
          <div
            v-for="(r, i) in rows"
            :key="i"
            :class="['hy-tl-label', `hy-tl-label--${r.kind}`, ...labelDecor(r), { 'hy-selected': r.kind !== 'group' && view.selected.value === r.block.id }]"
            :style="{ paddingLeft: `${r.depth * 14 + 6}px` }"
          >
            <MarkupHead v-if="r.kind === 'group'" :markup="r.markup" :level="3" />
            <span v-else-if="r.kind === 'bar'" class="hy-tl-name" @click="focusBar(r.block.id)">
              <span class="hy-tone-dot" :class="`hy-tone--${blockProps(r.block).tone}`" aria-hidden="true" />
              <span v-if="blockProps(r.block).key" class="hy-key">{{ blockProps(r.block).key }}</span>
              {{ nameOf(r.block) }}
            </span>
            <span
              v-else
              class="hy-tl-name hy-tl-entry"
              tabindex="0"
              :data-hy-block="r.block.id"
              @focus="view.selected.value = r.block.id"
            >
              {{ nameOf(r.block) }}
            </span>
          </div>
        </div>
        <div class="hy-tl-canvas" :style="{ width: `${width}px`, height: `${rows.length * ROW}px` }">
          <svg class="hy-tl-arrows" :width="width" :height="rows.length * ROW" aria-hidden="true">
            <defs>
              <marker id="hy-arrowhead" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M0,0 L7,3.5 L0,7 z" />
              </marker>
            </defs>
            <path v-for="a in arrows" :key="a.id" :d="a.d" marker-end="url(#hy-arrowhead)" :data-link="a.id" />
          </svg>
          <template v-for="(r, i) in rows" :key="i">
            <div
              v-if="r.kind === 'group' && r.span"
              :class="['hy-tl-summary', `hy-tone--${markupProps(r.markup).tone}`]"
              :data-hy-summary="r.markup.id"
              :style="{ top: `${i * ROW + ROW / 2 - 5}px`, left: `${x(ms(r.span.start))}px`, width: `${Math.max(4, x(endMs(r.span)) - x(ms(r.span.start)))}px` }"
              :title="`${nameOf(r.markup)}: ${r.span.start} – ${r.span.end}`"
            >
              <div class="hy-tl-fill" :style="{ width: `${(r.span.progress ?? 0) * 100}%` }" />
            </div>
            <div
              v-else-if="r.kind === 'bar'"
              :class="[
                'hy-tl-bar',
                `hy-tone--${blockProps(r.block).tone}`,
                colorClass(blockProps(r.block).color),
                {
                  'hy-selected': view.selected.value === r.block.id,
                  'hy-tl-movable': dragActions(r.block.id).has('move'),
                  'hy-tl-dragging': drag.id === r.block.id,
                  'hy-busy': view.busy.value.includes(r.block.id),
                },
              ]"
              tabindex="0"
              role="button"
              :data-hy-block="r.block.id"
              :data-hy-bar="r.block.id"
              :aria-label="`${nameOf(r.block)}, ${shown(r).start} to ${shown(r).end}`"
              :title="tip(r)"
              :style="{ top: `${i * ROW + 6}px`, left: `${x(ms(shown(r).start))}px`, width: `${Math.max(6, x(endMs(shown(r))) - x(ms(shown(r).start)))}px` }"
              @focus="view.selected.value = r.block.id"
              @pointerdown="down($event, r.block, 'move')"
              @pointerup="up(r)"
            >
              <div class="hy-tl-fill" :style="{ width: `${(r.span.progress ?? 0) * 100}%` }" />
              <span class="hy-tl-bar-label">{{ nameOf(r.block) }}</span>
              <div
                v-if="dragActions(r.block.id).has('start')"
                class="hy-tl-grip hy-tl-grip--start"
                @pointerdown="down($event, r.block, 'start')"
                @pointerup.stop="up(r)"
              />
              <div
                v-if="dragActions(r.block.id).has('end')"
                class="hy-tl-grip hy-tl-grip--end"
                @pointerdown="down($event, r.block, 'end')"
                @pointerup.stop="up(r)"
              />
            </div>
          </template>
        </div>
      </div>
    </div>
    <aside v-if="selectedBar" class="hy-tl-detail" aria-label="Selected bar">
      <BlockNode :key="selectedBar.id" :block="selectedBar" />
    </aside>
  </div>
</template>
