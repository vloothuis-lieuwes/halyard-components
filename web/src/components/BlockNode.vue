<script setup lang="ts">
import type { Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { blockRenderer } from "../registry";

/** Draws a block with the renderer the registry has for its type, or the unsupported placeholder. */
const props = withDefaults(defineProps<{ block: Block; menu?: boolean; showText?: boolean }>(), { menu: false, showText: true });
const renderer = computed(() => blockRenderer(props.block.type));
</script>

<template>
  <component :is="renderer" :block="props.block" :menu="props.menu" :show-text="props.showText" />
</template>
