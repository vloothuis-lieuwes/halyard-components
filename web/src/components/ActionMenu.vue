<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { onBeforeUnmount, ref, watch } from "vue";
import ActionButton from "./ActionButton.vue";
import HyIcon from "./HyIcon.vue";

/** One menu button for the actions that share a `props.menu` label (vocabulary 15), in page order. */
const props = withDefaults(defineProps<{ label: string; actions: Action[]; perf?: Performance; small?: boolean }>(), {
  perf: () => ({}),
  small: false,
});
const open = ref(false);
const root = ref<HTMLElement | null>(null);
const main = (): boolean => props.actions.some((a) => a.weight === "main");

function outside(e: PointerEvent): void {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}
watch(open, (on) => (on ? document.addEventListener("pointerdown", outside) : document.removeEventListener("pointerdown", outside)));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <div ref="root" class="hy-action-menu" :data-menu="props.label" @keydown.esc="open = false">
    <button
      type="button"
      :class="['hy-act', main() ? 'hy-act--main' : 'hy-act--other', { 'hy-act--small': props.small }]"
      aria-haspopup="true"
      :aria-expanded="open"
      @click.stop="open = !open"
    >
      {{ props.label }}<HyIcon name="chevron-down" :size="14" />
    </button>
    <div v-if="open" class="hy-menu-list hy-action-menu-list" role="menu" @click="open = false">
      <div class="hy-actions">
        <ActionButton v-for="a in props.actions" :key="a.id" :action="a" :perf="props.perf" small />
      </div>
    </div>
  </div>
</template>
