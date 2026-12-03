<script setup lang="ts">
import type { Input } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId } from "vue";
import { filled, initialValue } from "../context";

/** Asks for an action's form inputs (core 6.5). Unknown input types are text. */
const props = defineProps<{ title: string; help?: string; inputs: Input[]; confirm?: string; weight?: string }>();
const emit = defineEmits<{ confirm: [values: Record<string, unknown>]; cancel: [] }>();

const uid = useId();
const values = reactive<Record<string, unknown>>(Object.fromEntries(props.inputs.map((i) => [i.name, initialValue(i)])));
const ok = computed(() => props.inputs.every((i) => !i.required || filled(i, values[i.name])));
const root = ref<HTMLElement | null>(null);
let returnTo: Element | null = null;

const kind = (i: Input): string =>
  ["longtext", "choice", "multichoice", "date", "number", "boolean"].includes(i.type) ? i.type : "text";

function toggle(name: string, value: string, on: boolean): void {
  const cur = (values[name] as string[]) ?? [];
  values[name] = on ? [...cur, value] : cur.filter((v) => v !== value);
}

function send(): void {
  if (!ok.value) return;
  const out: Record<string, unknown> = {};
  for (const i of props.inputs) {
    const v = values[i.name];
    if (i.type === "number") {
      if (v !== "" && v !== undefined) out[i.name] = Number(v);
    } else if (i.type === "boolean" || filled(i, v) || i.required) out[i.name] = v;
  }
  emit("confirm", out);
}

function trap(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    e.stopPropagation();
    emit("cancel");
    return;
  }
  if (e.key !== "Tab" || !root.value) return;
  const items = [...root.value.querySelectorAll<HTMLElement>("input,select,textarea,button:not([disabled])")];
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last?.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first?.focus();
  }
}

onMounted(() => {
  returnTo = document.activeElement;
  root.value?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
});
onBeforeUnmount(() => {
  if (returnTo instanceof HTMLElement) returnTo.focus();
});
</script>

<template>
  <div class="hy-dialog-backdrop" @click.self="emit('cancel')">
    <form
      ref="root"
      class="hy-dialog"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`${uid}-title`"
      @submit.prevent="send"
      @keydown="trap"
    >
      <h2 :id="`${uid}-title`" class="hy-dialog-title">{{ props.title }}</h2>
      <p v-if="props.help" class="hy-dialog-help">{{ props.help }}</p>
      <div v-for="i in props.inputs" :key="i.name" class="hy-input" :data-input="i.name">
        <template v-if="kind(i) === 'boolean'">
          <label><input v-model="values[i.name]" type="checkbox" :name="i.name" /> {{ i.label }}</label>
        </template>
        <fieldset v-else-if="kind(i) === 'multichoice'">
          <legend>{{ i.label }}<span v-if="i.required" aria-hidden="true">*</span></legend>
          <label v-for="c in i.choices ?? []" :key="c.value">
            <input
              type="checkbox"
              :name="i.name"
              :value="c.value"
              :checked="((values[i.name] as string[]) ?? []).includes(c.value)"
              @change="toggle(i.name, c.value, ($event.target as HTMLInputElement).checked)"
            />
            {{ c.label }}
          </label>
        </fieldset>
        <template v-else>
          <label :for="`${uid}-${i.name}`">{{ i.label }}<span v-if="i.required" aria-hidden="true">*</span></label>
          <select v-if="kind(i) === 'choice'" :id="`${uid}-${i.name}`" v-model="values[i.name]" :name="i.name" :required="i.required">
            <option v-if="!i.required" value="">(none)</option>
            <option v-for="c in i.choices ?? []" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
          <textarea
            v-else-if="kind(i) === 'longtext'"
            :id="`${uid}-${i.name}`"
            v-model="values[i.name] as string"
            :name="i.name"
            :required="i.required"
            rows="4"
          />
          <input
            v-else
            :id="`${uid}-${i.name}`"
            v-model="values[i.name]"
            :type="kind(i)"
            :name="i.name"
            :required="i.required"
          />
        </template>
      </div>
      <div class="hy-dialog-buttons">
        <button type="button" class="hy-act" @click="emit('cancel')">Cancel</button>
        <button type="submit" :class="['hy-act', `hy-act--${props.weight === 'decline' ? 'decline' : 'main'}`]" :disabled="!ok">
          {{ props.confirm ?? "OK" }}
        </button>
      </div>
    </form>
  </div>
</template>
