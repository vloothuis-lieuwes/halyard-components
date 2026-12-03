<script setup lang="ts">
import type { TreeNode } from "@sourcehaven/halyard";
import { PageIndex } from "../context";
import { markupProps } from "../vocab";
import BlockNode from "./BlockNode.vue";
import MarkupHead from "./MarkupHead.vue";

/** Draws the sections and parts of an item page. */
const props = withDefaults(defineProps<{ nodes: TreeNode[]; depth?: number }>(), { depth: 0 });
</script>

<template>
  <template v-for="(n, i) in props.nodes" :key="n.block?.id ?? n.markup?.id ?? i">
    <section
      v-if="n.markup"
      :class="[props.depth === 0 ? 'hy-item-section' : 'hy-item-part', `hy-tone--${markupProps(n.markup).tone}`]"
      :data-hy-section="n.markup.id"
    >
      <MarkupHead :markup="n.markup" :shown="PageIndex.blocksIn(n).length" :level="props.depth + 2" />
      <ItemNodes :nodes="n.children" :depth="props.depth + 1" />
    </section>
    <BlockNode v-else-if="n.block" :block="n.block" />
  </template>
</template>
