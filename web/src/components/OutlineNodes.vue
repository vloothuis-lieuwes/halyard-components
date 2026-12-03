<script setup lang="ts">
import type { TreeNode } from "@sourcehaven/halyard";
import { PageIndex } from "../context";
import { markupProps, typeClass } from "../vocab";
import BlockNode from "./BlockNode.vue";
import MarkupHead from "./MarkupHead.vue";

/** Draws tree nodes as the outline with tones, badges and actions. */
const props = withDefaults(defineProps<{ nodes: TreeNode[]; depth?: number }>(), { depth: 0 });
const shown = (n: TreeNode): number => PageIndex.blocksIn(n).length;
</script>

<template>
  <template v-for="(n, i) in props.nodes" :key="n.block?.id ?? n.markup?.id ?? i">
    <section
      v-if="n.markup"
      :class="['hy-outline-markup', `hy-outline-markup--${typeClass(n.markup.kind)}`, `hy-tone--${markupProps(n.markup).tone}`]"
      :data-depth="props.depth"
    >
      <MarkupHead :markup="n.markup" :shown="shown(n)" :level="props.depth + 2" />
      <OutlineNodes :nodes="n.children" :depth="props.depth + 1" />
    </section>
    <BlockNode v-else-if="n.block" :block="n.block" />
  </template>
</template>
