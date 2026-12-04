<script setup lang="ts">
import { nameOf, type TreeNode } from "@sourcehaven/halyard";
import { computed } from "vue";
import { plainClick } from "../app";
import { firstNavigation, PageIndex, useView } from "../context";
import { decorations } from "../decor";
import { decodeDashboardV1, decodeTileV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";
import BlockNode from "./BlockNode.vue";
import HyIcon from "./HyIcon.vue";
import TileBody from "./TileBody.vue";
import DecorBox from "./DecorBox.vue";

/**
 * The `dashboard@1` lens: a grid `columns` wide of `tile@1` cards, filled
 * row by row in page order (vocabulary 11.3). A tile spans `width`
 * columns, clamped to the grid; one that does not fit starts a new row.
 */
const view = useView();
const cols = computed(() => Math.min(4, Math.max(1, decodeDashboardV1(view.page.value.props ?? {}).value.columns || 3)));

interface Tile {
  node: TreeNode;
  span: number;
  row: number;
  col: number;
}

const tiles = computed<Tile[]>(() => {
  const out: Tile[] = [];
  let row = 1;
  let col = 1;
  for (const n of view.index.value.root.children) {
    if (!n.markup) continue;
    const span = Math.min(cols.value, Math.max(1, decodeTileV1(n.markup.props).value.width || 1));
    if (col + span - 1 > cols.value) {
      row++;
      col = 1;
    }
    out.push({ node: n, span, row, col });
    col += span;
  }
  return out;
});
const loose = computed(() => view.index.value.root.children.filter((n) => n.block));
/* The tile's first navigation action is the arrow in its corner, as in the SPA; the others stay buttons. */
const openAction = (n: TreeNode) => firstNavigation(view.resolver.value.markupActions(n.markup!.id));
const openHref = (n: TreeNode): string | undefined => {
  const a = openAction(n);
  const to = a ? view.resolver.value.fill(a, n.markup!.id) : null;
  return to ? view.href(to) : undefined;
};
const restActions = (n: TreeNode) => {
  const a = openHref(n) ? openAction(n) : undefined;
  return view.resolver.value.markupActions(n.markup!.id).filter((x) => x !== a);
};
function openTile(e: MouseEvent, n: TreeNode): void {
  const a = openAction(n);
  if (!a || !plainClick(e)) return;
  e.preventDefault();
  view.run(a, { subject: n.markup!.id });
}
const tone = (n: TreeNode): string => decodeTileV1(n.markup?.props).value.tone;
</script>

<template>
  <div class="hy-lens hy-dashboard" :style="{ '--hy-dash-cols': cols }">
    <div
      v-for="t in tiles"
      :key="t.node.markup!.id"
      class="hy-tile-cell"
      :data-grid="`${t.row}/${t.col}/${t.span}`"
      :style="{ gridColumn: `${t.col} / span ${t.span}`, gridRow: t.row }"
    >
    <DecorBox :items="decorations('markup', t.node.markup!.kind, t.node.markup!.decor)">
      <section :class="['hy-tile', `hy-tone--${tone(t.node)}`]" :data-hy-markup="t.node.markup!.id">
        <header class="hy-tile-head">
          <h2 class="hy-tile-title">{{ nameOf(t.node.markup!) }}</h2>
          <ActionBar :actions="restActions(t.node)" :perf="{ subject: t.node.markup!.id }" small />
          <a
            v-if="openHref(t.node)"
            class="hy-tile-open"
            :href="openHref(t.node)"
            :title="openAction(t.node)!.label"
            :aria-label="`${openAction(t.node)!.label}: ${nameOf(t.node.markup!)}`"
            :data-action="openAction(t.node)!.id"
            @click="openTile($event, t.node)"
          ><HyIcon name="arrow-up-right" :size="16" /></a>
        </header>
        <div class="hy-tile-body">
          <TileBody :title="nameOf(t.node.markup!)" :blocks="PageIndex.blocksIn(t.node)" />
        </div>
      </section>
    </DecorBox>
    </div>
    <div v-if="loose.length" class="hy-tile-loose">
      <BlockNode v-for="n in loose" :key="n.block!.id" :block="n.block!" />
    </div>
  </div>
</template>
