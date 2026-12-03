<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { useView } from "../context";

/** A row of action buttons. `perf` names the subject the actions apply to. */
const props = withDefaults(defineProps<{ actions: Action[]; perf?: Performance; small?: boolean; label?: string }>(), {
  perf: () => ({}),
  small: false,
  label: "Actions",
});
const view = useView();
</script>

<template>
  <div v-if="props.actions.length" class="hy-actions" role="group" :aria-label="props.label">
    <button
      v-for="a in props.actions"
      :key="a.id"
      type="button"
      :class="['hy-act', `hy-act--${a.weight ?? 'other'}`, { 'hy-act--small': props.small }]"
      :title="a.help"
      :disabled="view.pending.value && !!a.submit"
      :aria-keyshortcuts="a.key"
      :data-action="a.id"
      @click.stop="view.run(a, props.perf)"
    >
      {{ a.label }}<kbd v-if="a.key" aria-hidden="true">{{ a.key }}</kbd>
    </button>
  </div>
</template>
