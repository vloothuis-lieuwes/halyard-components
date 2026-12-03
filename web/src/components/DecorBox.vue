<script setup lang="ts">
import type { Decorated } from "@sourcehaven/halyard";
import { decorClass } from "../decor";

/** Wraps its content in one box per decoration, outermost first. With no decorations it adds nothing. */
const props = defineProps<{ items: readonly Decorated[] }>();
</script>

<template>
  <div v-if="props.items.length" :class="['hy-decor', 'hy-decor-box', ...decorClass(props.items[0]!)]" :data-hy-decor="props.items[0]!.name">
    <DecorBox :items="props.items.slice(1)"><slot /></DecorBox>
  </div>
  <slot v-else />
</template>
