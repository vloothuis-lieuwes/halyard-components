<script setup lang="ts">
import type { TreeNode } from "@sourcehaven/halyard";
import { PageIndex } from "../context";
import { decorations } from "../decor";
import { markupProps } from "../vocab";
import BlockNode from "./BlockNode.vue";
import DecorBox from "./DecorBox.vue";
import MarkupHead from "./MarkupHead.vue";
import TabBar from "./TabBar.vue";
import { segments } from "../tabs";

/** Draws the sections and parts of an item page. */
const props = withDefaults(defineProps<{ nodes: TreeNode[]; depth?: number }>(), { depth: 0 });
</script>

<template>
  <template v-for="(seg, i) in segments(props.nodes)" :key="seg.kind === 'tabs' ? 'tabs' : (seg.node.block?.id ?? seg.node.markup?.id ?? i)">
    <TabBar v-if="seg.kind === 'tabs'" :tabs="seg.tabs" v-slot="{ node }">
      <ItemNodes :nodes="node.children" :depth="props.depth + 1" />
    </TabBar>
    <template v-else><template v-for="n in [seg.node]" :key="0">
    <DecorBox v-if="n.markup" :items="decorations('markup', n.markup.kind, n.markup.decor)">
      <section
        :class="[props.depth === 0 ? 'hy-item-section' : 'hy-item-part', `hy-tone--${markupProps(n.markup).tone}`]"
        :data-hy-section="n.markup.id"
      >
        <MarkupHead :markup="n.markup" :shown="PageIndex.blocksIn(n).length" :level="props.depth + 2" />
        <ItemNodes :nodes="n.children" :depth="props.depth + 1" />
      </section>
    </DecorBox>
    <BlockNode v-else-if="n.block" :block="n.block" />
    </template></template>
  </template>
</template>
