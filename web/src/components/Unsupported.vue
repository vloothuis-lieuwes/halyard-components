<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { useView } from "../context";
import ActionBar from "./ActionBar.vue";

/** Stands in for a block of a type this client does not draw: its label, its type and its actions. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const actions = computed(() => view.resolver.value.blockActions(props.block.id));
</script>

<template>
  <article
    :class="['hy-block', 'hy-unsupported', { 'hy-selected': view.selected.value === props.block.id }]"
    tabindex="0"
    :data-hy-block="props.block.id"
    :aria-label="nameOf(props.block)"
    @focus="view.selected.value = props.block.id"
  >
    <header class="hy-block-head">
      <span class="hy-title">{{ nameOf(props.block) }}</span>
      <span class="hy-unsupported-type">unsupported {{ props.block.type }}</span>
    </header>
    <ActionBar :actions="actions" :perf="{ subject: props.block.id }" small />
  </article>
</template>
