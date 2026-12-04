<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { capSeries, categories, colorOf, niceMax, slicePath, valueAt } from "../chart";
import { computed, inject } from "vue";
import { tileTitleKey, useView } from "../context";
import { decodeChartV1 } from "../vocab";

/**
 * A `chart@1` drawn as SVG (vocabulary 11.3): grouped bars, stacked bars,
 * lines or a pie of the first series. Series and points keep their order;
 * the client never sorts, sums across x or fills gaps. The fields are the
 * same data as text, for screen readers.
 */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
/* A label that repeats the tile title is left out, as in the SPA. */
const tileTitle = inject(tileTitleKey, "");
const p = computed(() => decodeChartV1(props.block.props).value);
const series = computed(() => capSeries(p.value.series));
const xs = computed(() => categories(series.value));
const W = 480;
const H = 200;
const L = 36;
const B = 24;
const plotW = W - L - 8;
const plotH = H - B - 8;

const yMax = computed(() => {
  let m = 0;
  if (p.value.kind === "stacked") {
    for (const x of xs.value) m = Math.max(m, series.value.reduce((s, ser) => s + Math.max(0, valueAt(ser, x) ?? 0), 0));
  } else for (const s of series.value) for (const pt of s.points) m = Math.max(m, pt.y);
  return niceMax(m);
});
const ticks = computed(() => {
  const out: number[] = [];
  for (let v = 0; v <= yMax.value.max + 1e-9; v += yMax.value.step) out.push(v);
  return out;
});
const y = (v: number): number => 8 + plotH - (Math.max(0, v) / yMax.value.max) * plotH;
const band = computed(() => plotW / Math.max(1, xs.value.length));
const bx = (i: number): number => L + i * band.value;

const bars = computed(() => {
  const out: { x: number; y: number; w: number; h: number; fill: string; title: string }[] = [];
  const n = series.value.length;
  xs.value.forEach((x, i) => {
    if (p.value.kind === "stacked") {
      let acc = 0;
      const w = band.value * 0.6;
      series.value.forEach((s, si) => {
        const v = Math.max(0, valueAt(s, x) ?? 0);
        if (!v) return;
        out.push({ x: bx(i) + band.value * 0.2, y: y(acc + v), w, h: y(acc) - y(acc + v), fill: colorOf(s.tone, si), title: `${s.label}, ${x}: ${v}` });
        acc += v;
      });
    } else {
      const w = (band.value * 0.7) / Math.max(1, n);
      series.value.forEach((s, si) => {
        const v = valueAt(s, x);
        if (v === null) return;
        out.push({ x: bx(i) + band.value * 0.15 + si * w, y: y(v), w: Math.max(1, w - 1), h: y(0) - y(v), fill: colorOf(s.tone, si), title: `${s.label}, ${x}: ${v}` });
      });
    }
  });
  return out;
});

const lines = computed(() =>
  series.value.map((s, si) => {
    const pts = s.points
      .map((pt) => ({ i: xs.value.indexOf(pt.x), v: pt.y }))
      .filter((q) => q.i >= 0 && Number.isFinite(q.v))
      .map((q) => ({ cx: bx(q.i) + band.value / 2, cy: y(q.v), v: q.v, x: xs.value[q.i]! }));
    return { label: s.label, color: colorOf(s.tone, si), pts, d: pts.map((q, i) => `${i ? "L" : "M"} ${q.cx} ${q.cy}`).join(" ") };
  }),
);

const R = 80;
const slices = computed(() => {
  const s = series.value[0];
  if (!s) return [];
  const pts = s.points.filter((pt) => pt.y > 0);
  const total = pts.reduce((a, pt) => a + pt.y, 0);
  let a = 0;
  return pts.map((pt, i) => {
    const a0 = a;
    a += (pt.y / total) * Math.PI * 2;
    return { d: slicePath(R, a0, a), fill: colorOf("neutral", i), label: pt.x, v: pt.y };
  });
});
const legend = computed(() =>
  p.value.kind === "pie" ? slices.value.map((s) => ({ label: `${s.label} (${s.v})`, color: s.fill })) : series.value.map((s, i) => ({ label: s.label, color: colorOf(s.tone, i) })),
);
/* One series as bars: the SPA's bar list (label, bar, value per row), in point order, scaled to the largest value. */
const barList = computed(() => p.value.kind === "bar" && series.value.length === 1);
const listRows = computed(() => {
  const s = series.value[0];
  if (!s) return [];
  const max = Math.max(0, ...s.points.map((pt) => pt.y));
  return s.points.map((pt, i) => ({ key: `${i}:${pt.x}`, x: pt.x, y: pt.y, pct: max > 0 ? Math.max(0, (pt.y / max) * 100) : 0, color: colorOf(s.tone, 0) }));
});
const short = (x: string): string => (x.length > 10 ? x.slice(0, 9) + "…" : x);
</script>

<template>
  <figure class="hy-chart" tabindex="0" :data-hy-block="props.block.id" :data-kind="p.kind" @focus="view.selected.value = props.block.id">
    <figcaption v-if="nameOf(props.block) !== tileTitle" class="hy-chart-label">{{ nameOf(props.block) }}</figcaption>
    <ul v-if="barList" class="hy-bar-list" :aria-label="nameOf(props.block)">
      <li v-for="r in listRows" :key="r.key" class="hy-bar-row">
        <span class="hy-bar-label">{{ r.x }}</span>
        <span class="hy-bar-track" aria-hidden="true"><span class="hy-bar-fill" :style="{ width: `${r.pct}%`, background: r.color }" /></span>
        <span class="hy-bar-value">{{ r.y }}</span>
      </li>
    </ul>
    <svg v-else-if="p.kind === 'pie'" class="hy-chart-svg hy-chart-pie" :viewBox="`0 0 ${2 * R} ${2 * R}`" role="img" :aria-label="nameOf(props.block)">
      <path v-for="(s, i) in slices" :key="i" :d="s.d" :fill="s.fill" stroke="var(--rl-color-bg)" stroke-width="1"><title>{{ s.label }}: {{ s.v }}</title></path>
    </svg>
    <svg v-else class="hy-chart-svg" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="nameOf(props.block)">
      <g class="hy-chart-grid">
        <template v-for="t in ticks" :key="t">
          <line :x1="L" :x2="W - 8" :y1="y(t)" :y2="y(t)" />
          <text :x="L - 4" :y="y(t) + 3" text-anchor="end">{{ Number(t.toFixed(2)) }}</text>
        </template>
        <text v-if="p.unit" :x="2" :y="10" class="hy-chart-unit">{{ p.unit }}</text>
      </g>
      <g class="hy-chart-x">
        <text v-for="(x, i) in xs" :key="x" :x="bx(i) + band / 2" :y="H - 8" text-anchor="middle">{{ short(x) }}</text>
      </g>
      <template v-if="p.kind === 'line'">
        <g v-for="(l, i) in lines" :key="i">
          <path :d="l.d" fill="none" :stroke="l.color" stroke-width="2" />
          <circle v-for="(q, j) in l.pts" :key="j" :cx="q.cx" :cy="q.cy" r="3" :fill="l.color"><title>{{ l.label }}, {{ q.x }}: {{ q.v }}</title></circle>
        </g>
      </template>
      <template v-else>
        <rect v-for="(b, i) in bars" :key="i" class="hy-chart-bar" :x="b.x" :y="b.y" :width="b.w" :height="Math.max(0, b.h)" :fill="b.fill" rx="2"><title>{{ b.title }}</title></rect>
      </template>
    </svg>
    <ul v-if="!barList && (legend.length > 1 || p.kind === 'pie')" class="hy-chart-legend">
      <li v-for="(l, i) in legend" :key="i"><span class="hy-chart-swatch" :style="{ background: l.color }" />{{ l.label }}</li>
    </ul>
    <dl v-if="p.fields.length" class="hy-visually-hidden">
      <template v-for="(f, i) in p.fields" :key="i"><dt>{{ f.label }}</dt><dd>{{ f.value }}</dd></template>
    </dl>
  </figure>
</template>
