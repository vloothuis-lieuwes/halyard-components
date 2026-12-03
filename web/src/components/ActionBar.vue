<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import ActionButton from "./ActionButton.vue";

/** A row of action buttons. `perf` names the subject the actions apply to. */
const props = withDefaults(defineProps<{ actions: Action[]; perf?: Performance; small?: boolean; label?: string }>(), {
  perf: () => ({}),
  small: false,
  label: "Actions",
});
</script>

<template>
  <div v-if="props.actions.length" class="hy-actions" role="group" :aria-label="props.label">
    <ActionButton v-for="a in props.actions" :key="a.id" :action="a" :perf="props.perf" :small="props.small" />
  </div>
</template>
