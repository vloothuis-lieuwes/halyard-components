<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { colorOf, sankey } from "../chart";
import { useView } from "../context";
import { tagOf } from "../format";
import { decodeFlowV1, sentColor } from "../vocab";

/** A `flow@1` drawn as a sankey (vocabulary 11.6). The fields hold the same data as text. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const p = computed(() => decodeFlowV1(props.block.props).value);
const W = 640;
const H = 280;
const NW = 12;
const layout = computed(() => sankey(p.value.nodes, p.value.edges, W - 160, H, NW));
const label = (id: string): string => p.value.nodes.find((n) => n.id === id)?.label ?? id;
/* Selecting a node selects the block with that id, when the page has one (vocabulary 11.6). */
function pick(id: string): void {
  if (!view.index.value.blocks.has(id)) return;
  view.selected.value = id;
  document.querySelector<HTMLElement>(`[data-hy-block="${CSS.escape(id)}"]`)?.focus();
}
/* A node `color` (vocabulary 2) paints it with that palette colour; otherwise the tone or the series palette. */
const nodeFill = (n: { tone: string; id: string }, i: number): string => {
  const c = sentColor(p.value.nodes.find((x) => x.id === n.id));
  return c ? `var(--hy-color-${tagOf(c)})` : colorOf(n.tone, i);
};
const band = (e: { x0: number; y0: number; x1: number; y1: number }): string => {
  const m = (e.x0 + e.x1) / 2;
  return `M ${e.x0} ${e.y0} C ${m} ${e.y0}, ${m} ${e.y1}, ${e.x1} ${e.y1}`;
};
</script>

<template>
  <figure class="hy-flow" tabindex="0" :data-hy-block="props.block.id" @focus="view.selected.value = props.block.id">
    <figcaption class="hy-chart-label">{{ nameOf(props.block) }}</figcaption>
    <svg class="hy-chart-svg" :viewBox="`-4 -4 ${W + 8} ${H + 8}`" role="img" :aria-label="nameOf(props.block)">
      <g transform="translate(80 0)">
        <path
          v-for="(e, i) in layout.edges"
          :key="i"
          class="hy-flow-edge"
          :d="band(e)"
          :stroke-width="e.w"
          fill="none"
        ><title>{{ label(e.from) }} → {{ label(e.to) }}: {{ e.value }}</title></path>
        <g
          v-for="(n, i) in layout.nodes"
          :key="n.id"
          :class="['hy-flow-node', { 'hy-flow-node--link': view.index.value.blocks.has(n.id), 'hy-selected': view.selected.value === n.id }]"
          :data-node="n.id"
          :tabindex="view.index.value.blocks.has(n.id) ? 0 : undefined"
          :role="view.index.value.blocks.has(n.id) ? 'button' : undefined"
          @click="pick(n.id)"
          @keydown.enter="pick(n.id)"
        >
          <rect :x="n.x" :y="n.y" :width="NW" :height="n.h" :fill="nodeFill(n, i)" rx="2"><title>{{ n.label }}</title></rect>
          <text
            :x="n.col === 0 ? n.x - 4 : n.x + NW + 4"
            :y="n.y + n.h / 2 + 4"
            :text-anchor="n.col === 0 ? 'end' : 'start'"
            class="hy-flow-label"
          >{{ n.label }}</text>
        </g>
      </g>
    </svg>
    <dl v-if="p.fields.length" class="hy-visually-hidden">
      <template v-for="(f, i) in p.fields" :key="i"><dt>{{ f.label }}</dt><dd>{{ f.value }}</dd></template>
    </dl>
  </figure>
</template>
