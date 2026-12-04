<script setup lang="ts">
import { nameOf, validPath, type Block } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useApp } from "../app";
import { decodeSwitchV1 } from "../vocab";
import HyIcon from "./HyIcon.vue";

/**
 * A `switch@1`: a picker of places, such as spaces. It shows the selected
 * option. Choosing another opens its path as a new stack bottom; the app
 * asks first when a form has unsaved edits. Options with a bad path are
 * left out.
 */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const app = useApp();
const p = computed(() => decodeSwitchV1(props.block.props).value);
const options = computed(() => p.value.options.slice(0, 50).map((o, i) => ({ ...o, i })).filter((o) => validPath(o.path)));
const current = computed(() => p.value.options[p.value.selected]?.label || nameOf(props.block));
const open = ref(false);
const root = ref<HTMLElement | null>(null);

function choose(path: string, i: number): void {
  open.value = false;
  if (i !== p.value.selected) app.open(path, "reset");
}

function outside(e: PointerEvent): void {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}
watch(open, (on) => (on ? document.addEventListener("pointerdown", outside) : document.removeEventListener("pointerdown", outside)));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <div ref="root" class="hy-switch" :data-hy-block="props.block.id">
    <button
      type="button"
      class="hy-switch-button"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="`${nameOf(props.block)}: ${current}`"
      @click="open = !open"
      @keydown.esc="open = false"
    >
      <HyIcon name="layout" :size="18" />
      <span class="hy-visually-hidden">{{ nameOf(props.block) }}</span>
      <span class="hy-switch-label">{{ current }}</span>
      <HyIcon name="chevron-down" :size="14" />
    </button>
    <ul v-if="open" class="hy-switch-list" role="listbox" :aria-label="nameOf(props.block)" @keydown.esc="open = false">
      <li v-for="o in options" :key="o.path" role="option" :aria-selected="o.i === p.selected">
        <button type="button" :class="{ 'hy-active': o.i === p.selected }" @click="choose(o.path, o.i)">
          {{ o.label }}<HyIcon v-if="o.i === p.selected" name="check" :size="14" />
        </button>
      </li>
    </ul>
  </div>
</template>
