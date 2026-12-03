<script setup lang="ts">
import { nameOf, type TreeNode } from "@sourcehaven/halyard";
import { computed } from "vue";
import { PageIndex, useView } from "../context";
import { decorations } from "../decor";
import { decodeDashboardV1, decodeTileV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";
import BlockNode from "./BlockNode.vue";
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
          <ActionBar :actions="view.resolver.value.markupActions(t.node.markup!.id)" :perf="{ subject: t.node.markup!.id }" small />
        </header>
        <div class="hy-tile-body">
          <BlockNode v-for="b in PageIndex.blocksIn(t.node)" :key="b.id" :block="b" />
        </div>
      </section>
    </DecorBox>
    </div>
    <div v-if="loose.length" class="hy-tile-loose">
      <BlockNode v-for="n in loose" :key="n.block!.id" :block="n.block!" />
    </div>
  </div>
</template>
