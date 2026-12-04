<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { useView } from "../context";

/**
 * A section action whose first input is a choice, drawn as the SPA's
 * "Add property default…" select. Choosing a value submits an action with
 * no other input, and otherwise opens the form with that value filled in.
 */
const props = defineProps<{ action: Action; perf: Performance }>();
const view = useView();
const input = computed(() => props.action.form![0]!);
const picked = ref("");

function choose(): void {
  const v = picked.value;
  picked.value = "";
  if (!v) return;
  const a = props.action;
  if ((a.form ?? []).length === 1) {
    view.run(a, { ...props.perf, values: { [input.value.name]: v } });
    return;
  }
  view.form.value = { action: a, perf: props.perf, inputs: (a.form ?? []).map((i, n) => (n === 0 ? { ...i, value: v } : { ...i })) };
}
</script>

<template>
  <label class="hy-choice-start" :data-action="props.action.id">
    <span class="hy-visually-hidden">{{ props.action.label }}</span>
    <select v-model="picked" :name="input.name" :disabled="view.running.value.includes(props.action.id)" @change="choose">
      <option value="" disabled>{{ props.action.label }}…</option>
      <option v-for="c in input.choices ?? []" :key="c.value" :value="c.value">{{ c.label }}</option>
    </select>
  </label>
</template>
