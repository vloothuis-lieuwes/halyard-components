<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { computed } from "vue";
import ActionButton from "./ActionButton.vue";
import ActionMenu from "./ActionMenu.vue";

/**
 * A row of action buttons. `perf` names the subject the actions apply to.
 * Actions that share a `props.menu` label are one menu button at the place
 * of the first of them (vocabulary 15).
 */
const props = withDefaults(defineProps<{ actions: Action[]; perf?: Performance; small?: boolean; label?: string }>(), {
  perf: () => ({}),
  small: false,
  label: "Actions",
});

type Item = { kind: "action"; action: Action } | { kind: "menu"; label: string; actions: Action[] };

/** Returns the menu label of an action, or "". */
function menuOf(a: Action): string {
  const m = (a.props as { menu?: unknown } | undefined)?.menu;
  return typeof m === "string" ? m.trim() : "";
}

const items = computed<Item[]>(() => {
  const out: Item[] = [];
  const menus = new Map<string, Extract<Item, { kind: "menu" }>>();
  for (const a of props.actions) {
    const m = menuOf(a);
    if (!m) {
      out.push({ kind: "action", action: a });
      continue;
    }
    const at = menus.get(m);
    if (at) at.actions.push(a);
    else {
      const item = { kind: "menu" as const, label: m, actions: [a] };
      menus.set(m, item);
      out.push(item);
    }
  }
  return out;
});
</script>

<template>
  <div v-if="props.actions.length" class="hy-actions" role="group" :aria-label="props.label">
    <template v-for="it in items" :key="it.kind === 'menu' ? `menu:${it.label}` : it.action.id">
      <ActionMenu v-if="it.kind === 'menu'" :label="it.label" :actions="it.actions" :perf="props.perf" :small="props.small" />
      <ActionButton v-else :action="it.action" :perf="props.perf" :small="props.small" />
    </template>
  </div>
</template>
