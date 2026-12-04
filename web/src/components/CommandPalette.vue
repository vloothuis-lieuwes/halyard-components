<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import type { PaletteItem } from "../app";
import HyIcon from "./HyIcon.vue";

/**
 * The command palette: a filter over the side page entries, the shell
 * navigation and the current page's actions. With a search page it offers
 * "Search for …" for the typed text.
 */
const props = defineProps<{ items: PaletteItem[]; search?: ((q: string) => void) | null }>();
const emit = defineEmits<{ close: [] }>();
const q = ref("");
const active = ref(0);
const input = ref<HTMLInputElement | null>(null);

const shown = computed<PaletteItem[]>(() => {
  const t = q.value.trim().toLowerCase();
  const list = t ? props.items.filter((i) => i.label.toLowerCase().includes(t) || i.group.toLowerCase().includes(t)) : props.items;
  const out = list.slice(0, 50);
  if (t && props.search) out.push({ id: "search", label: `Search for “${q.value.trim()}”`, group: "Search", icon: "search", run: () => props.search!(q.value.trim()) });
  return out;
});

function choose(i: PaletteItem | undefined): void {
  if (!i) return;
  emit("close");
  i.run();
}

function key(e: KeyboardEvent): void {
  if (e.key === "ArrowDown") active.value = Math.min(shown.value.length - 1, active.value + 1);
  else if (e.key === "ArrowUp") active.value = Math.max(0, active.value - 1);
  else if (e.key === "Enter") choose(shown.value[active.value]);
  else if (e.key === "Escape") emit("close");
  else return;
  e.preventDefault();
  e.stopPropagation();
}

onMounted(async () => {
  await nextTick();
  input.value?.focus();
});
</script>

<template>
  <div class="hy-dialog-backdrop hy-palette-backdrop" @click.self="emit('close')">
    <div class="hy-palette" role="dialog" aria-modal="true" aria-label="Command palette" @keydown="key">
      <div class="hy-palette-input">
        <HyIcon name="search" />
        <input ref="input" v-model="q" type="text" placeholder="Go to or run…" aria-label="Go to or run" @input="active = 0" />
        <kbd>esc</kbd>
      </div>
      <ul class="hy-palette-list" role="listbox">
        <li
          v-for="(i, n) in shown"
          :key="i.id"
          role="option"
          :aria-selected="n === active"
          :class="{ 'hy-active': n === active }"
          @mousemove="active = n"
          @click="choose(i)"
        >
          <HyIcon :name="i.icon ?? 'chevron-right'" />
          <span class="hy-palette-label">{{ i.label }}</span>
          <span class="hy-palette-group">{{ i.group }}</span>
          <kbd v-if="i.hint">{{ i.hint }}</kbd>
        </li>
        <li v-if="!shown.length" class="hy-palette-empty">Nothing matches.</li>
      </ul>
    </div>
  </div>
</template>
