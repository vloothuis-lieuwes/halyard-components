<script setup lang="ts">
import { relationChoices, relationPath, type Choice, type Input } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, ref, useId } from "vue";
import { useApp } from "../app";

/**
 * A `relation` input (design 5): the user types, the client fetches the
 * input's `source` page with the text as query `q` and offers its blocks
 * as choices. The value is the chosen block id. Without a source or a
 * page fetch it is a plain text input.
 */
const props = defineProps<{ input: Input; id: string; modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [v: string] }>();
const app = useApp();
const listId = useId();

const source = computed(() => (relationPath(props.input.source, "") ? props.input.source! : ""));
const known = new Map<string, string>((props.input.choices ?? []).map((c) => [c.value, c.label]));
const text = ref(known.get(props.modelValue) ?? props.modelValue);
const options = ref<Choice[]>([]);
const open = ref(false);
const active = ref(-1);
const loading = ref(false);
let ctl: AbortController | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

async function fetchChoices(q: string): Promise<void> {
  const path = relationPath(source.value, q);
  if (!path || !app.fetchPage) return;
  ctl?.abort();
  const c = new AbortController();
  ctl = c;
  loading.value = true;
  try {
    const page = await app.fetchPage(path, c.signal);
    if (c.signal.aborted) return;
    options.value = relationChoices(page).slice(0, 50);
    for (const o of options.value) known.set(o.value, o.label);
    active.value = options.value.length ? 0 : -1;
    open.value = true;
  } catch {
    if (!c.signal.aborted) options.value = [];
  } finally {
    if (ctl === c) loading.value = false;
  }
}

function typed(): void {
  if (!source.value) {
    emit("update:modelValue", text.value);
    return;
  }
  emit("update:modelValue", "");
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void fetchChoices(text.value), 200);
}

function choose(c: Choice): void {
  text.value = c.label;
  open.value = false;
  emit("update:modelValue", c.value);
}

function key(e: KeyboardEvent): void {
  if (!open.value || !options.value.length) {
    if (e.key === "ArrowDown") void fetchChoices(text.value);
    return;
  }
  if (e.key === "ArrowDown") active.value = Math.min(options.value.length - 1, active.value + 1);
  else if (e.key === "ArrowUp") active.value = Math.max(0, active.value - 1);
  else if (e.key === "Enter" && active.value >= 0) choose(options.value[active.value]!);
  else if (e.key === "Escape") {
    open.value = false;
    e.stopPropagation();
  } else return;
  e.preventDefault();
}

onBeforeUnmount(() => {
  ctl?.abort();
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <div class="hy-relation">
    <input
      :id="props.id"
      v-model="text"
      type="text"
      role="combobox"
      autocomplete="off"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-busy="loading || undefined"
      :name="props.input.name"
      :required="props.input.required"
      @input="typed"
      @focus="source && !options.length && fetchChoices(text)"
      @keydown="key"
      @blur="open = false"
    />
    <ul v-if="open && options.length" :id="listId" class="hy-relation-list" role="listbox">
      <li
        v-for="(o, i) in options"
        :key="o.value"
        role="option"
        :aria-selected="i === active"
        :class="{ 'hy-active': i === active }"
        @mousedown.prevent="choose(o)"
      >
        {{ o.label }}
      </li>
    </ul>
    <p v-else-if="open && !loading" class="hy-relation-empty">No matches</p>
  </div>
</template>
