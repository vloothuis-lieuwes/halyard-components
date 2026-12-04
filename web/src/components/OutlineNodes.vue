<script setup lang="ts">
import type { TreeNode } from "@sourcehaven/halyard";
import { PageIndex } from "../context";
import { decorations } from "../decor";
import { markupProps, typeClass } from "../vocab";
import BlockNode from "./BlockNode.vue";
import DecorBox from "./DecorBox.vue";
import MarkupHead from "./MarkupHead.vue";
import TabBar from "./TabBar.vue";
import { segments } from "../tabs";

/** Draws tree nodes as the outline with tones, badges and actions. */
const props = withDefaults(defineProps<{ nodes: TreeNode[]; depth?: number }>(), { depth: 0 });
const shown = (n: TreeNode): number => PageIndex.blocksIn(n).length;
</script>

<template>
  <template v-for="(seg, i) in segments(props.nodes)" :key="seg.kind === 'tabs' ? 'tabs' : (seg.node.block?.id ?? seg.node.markup?.id ?? i)">
    <TabBar v-if="seg.kind === 'tabs'" :tabs="seg.tabs" v-slot="{ node }">
      <OutlineNodes :nodes="node.children" :depth="props.depth + 1" />
    </TabBar>
    <template v-else><template v-for="n in [seg.node]" :key="0">
    <DecorBox v-if="n.markup" :items="decorations('markup', n.markup.kind, n.markup.decor)">
      <section
        :class="['hy-outline-markup', `hy-outline-markup--${typeClass(n.markup.kind)}`, `hy-tone--${markupProps(n.markup).tone}`]"
        :data-depth="props.depth"
      >
        <MarkupHead :markup="n.markup" :shown="shown(n)" :level="props.depth + 2" />
        <OutlineNodes :nodes="n.children" :depth="props.depth + 1" />
      </section>
    </DecorBox>
    <BlockNode v-else-if="n.block" :block="n.block" />
    </template></template>
  </template>
</template>
