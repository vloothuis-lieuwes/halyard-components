<script setup lang="ts">
import type { Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { decorations } from "../decor";
import { blockRenderer } from "../registry";
import DecorBox from "./DecorBox.vue";

/** Draws a block with the renderer the registry has for its type, or the unsupported placeholder, inside its decorations. */
const props = withDefaults(defineProps<{ block: Block; menu?: boolean; showText?: boolean }>(), { menu: false, showText: true });
const renderer = computed(() => blockRenderer(props.block.type));
const decor = computed(() => decorations("block", props.block.type, props.block.decor));
</script>

<template>
  <DecorBox :items="decor">
    <component :is="renderer" :block="props.block" :menu="props.menu" :show-text="props.showText" />
  </DecorBox>
</template>
