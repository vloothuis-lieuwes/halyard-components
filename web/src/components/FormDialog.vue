<script setup lang="ts">
import type { Input, Problem } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from "vue";
import { useApp } from "../app";
import { filled, initialValue } from "../context";
import { PENDING, useDelayed } from "../delay";
import FileInput from "./FileInput.vue";
import MarkdownInput from "./MarkdownInput.vue";
import RelationInput from "./RelationInput.vue";

/**
 * Asks for an action's form inputs (core 6.5). Unknown input types are
 * text. `relation`, `file` and `longtext` with `format: markdown` get their
 * own controls (design 5). While `busy` holds for more than half a second
 * the confirm button reads "Saving…". `problems` are the refusals of the
 * last try; the dialog stays open for them. While the values differ from
 * the initial ones, `formId` is in the app's register of unsaved forms.
 */
const props = withDefaults(
  defineProps<{
    title: string;
    help?: string;
    inputs: Input[];
    confirm?: string;
    weight?: string;
    busy?: boolean;
    problems?: Problem[];
    formId?: string;
    /** Draws the form in the page instead of as a modal dialog, as for a form page. */
    inline?: boolean;
    /** The cancel button's label; empty hides it. */
    cancelLabel?: string;
  }>(),
  { help: "", confirm: "OK", weight: "", busy: false, problems: () => [], formId: "", inline: false, cancelLabel: "Cancel" },
);
const emit = defineEmits<{ confirm: [values: Record<string, unknown>]; cancel: [] }>();

const app = useApp();
const uid = useId();
const start = Object.fromEntries(props.inputs.map((i) => [i.name, initialValue(i)]));
const values = reactive<Record<string, unknown>>({ ...start });
const uploading = ref(0);
const ok = computed(() => uploading.value === 0 && props.inputs.every((i) => !i.required || filled(i, values[i.name])));
const saving = useDelayed(() => props.busy, PENDING.actionDelayMs, PENDING.actionMinMs);
const saved = ref("");
const dirty = computed(
  () => JSON.stringify(values) !== saved.value && props.inputs.some((i) => JSON.stringify(values[i.name]) !== JSON.stringify(start[i.name])),
);
const root = ref<HTMLElement | null>(null);
let returnTo: Element | null = null;

const KNOWN = ["longtext", "choice", "multichoice", "date", "number", "boolean", "relation", "file"];
const kind = (i: Input): string => {
  if (i.type === "longtext" && (i as Input & { format?: unknown }).format === "markdown") return "markdown";
  return KNOWN.includes(i.type) ? i.type : "text";
};
const fieldProblems = (name: string): Problem[] => props.problems.filter((p) => p.path === `/values/${name}`);
const general = computed(() => props.problems.filter((p) => !p.path?.startsWith("/values/")));

function toggle(name: string, value: string, on: boolean): void {
  const cur = (values[name] as string[]) ?? [];
  values[name] = on ? [...cur, value] : cur.filter((v) => v !== value);
}

function send(): void {
  if (!ok.value || props.busy) return;
  const out: Record<string, unknown> = {};
  for (const i of props.inputs) {
    const v = values[i.name];
    if (i.type === "number") {
      if (v !== "" && v !== undefined) out[i.name] = Number(v);
    } else if (i.type === "boolean" || filled(i, v) || i.required) out[i.name] = v;
  }
  /* The edits are being saved, so they no longer count as unsaved; a refusal keeps the dialog open with them. */
  mark(false);
  saved.value = JSON.stringify(values);
  emit("confirm", out);
}

function cancel(): void {
  if (dirty.value && !window.confirm("Discard your changes?")) return;
  emit("cancel");
}

function trap(e: KeyboardEvent): void {
  if (e.key === "Escape" && !props.inline) {
    e.stopPropagation();
    cancel();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    send();
    return;
  }
  if (e.key !== "Tab" || !root.value || props.inline) return;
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

function mark(on: boolean): void {
  if (!props.formId) return;
  const has = app.dirty.value.has(props.formId);
  if (on === has) return;
  const next = new Set(app.dirty.value);
  if (on) next.add(props.formId);
  else next.delete(props.formId);
  app.dirty.value = next;
}
watch(dirty, mark);

onMounted(() => {
  returnTo = document.activeElement;
  root.value?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
});
onBeforeUnmount(() => {
  mark(false);
  if (!props.inline && returnTo instanceof HTMLElement) returnTo.focus();
});
</script>

<template>
  <div :class="props.inline ? 'hy-form-inline' : 'hy-dialog-backdrop'" @click.self="!props.inline && cancel()">
    <form
      ref="root"
      :class="['hy-dialog', { 'hy-dialog--inline': props.inline }]"
      :role="props.inline ? 'form' : 'dialog'"
      :aria-modal="props.inline ? undefined : 'true'"
      :aria-labelledby="`${uid}-title`"
      :aria-busy="props.busy || undefined"
      @submit.prevent="send"
      @keydown="trap"
    >
      <h2 :id="`${uid}-title`" class="hy-dialog-title">{{ props.title }}</h2>
      <p v-if="props.help" class="hy-dialog-help">{{ props.help }}</p>
      <ul v-if="general.length" class="hy-problems hy-problems--refused" role="alert">
        <li v-for="(p, n) in general" :key="n">{{ p.detail || p.code }}</li>
      </ul>
      <div v-for="i in props.inputs" :key="i.name" class="hy-input" :data-input="i.name" :data-kind="kind(i)">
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
          <RelationInput v-else-if="kind(i) === 'relation'" :id="`${uid}-${i.name}`" v-model="values[i.name] as string" :input="i" />
          <MarkdownInput
            v-else-if="kind(i) === 'markdown'"
            :id="`${uid}-${i.name}`"
            v-model="values[i.name] as string"
            :name="i.name"
            :required="i.required"
          />
          <FileInput
            v-else-if="kind(i) === 'file'"
            :id="`${uid}-${i.name}`"
            v-model="values[i.name] as string"
            :name="i.name"
            :required="i.required"
            @busy="(on: boolean) => (uploading += on ? 1 : -1)"
          />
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
            :min="i.min"
            :max="i.max"
            :step="i.step"
            :minlength="i.minLength"
            :maxlength="i.maxLength"
          />
        </template>
        <p v-for="(p, n) in fieldProblems(i.name)" :key="n" class="hy-field-problem" role="alert">{{ p.detail || p.code }}</p>
      </div>
      <div class="hy-dialog-buttons">
        <button v-if="props.cancelLabel" type="button" class="hy-act" @click="cancel">{{ props.cancelLabel }}</button>
        <button
          type="submit"
          :class="['hy-act', `hy-act--${props.weight === 'decline' ? 'decline' : 'main'}`]"
          :disabled="!ok || props.busy"
          :aria-busy="props.busy || undefined"
        >
          <span class="hy-act-labels">
            <span :class="['hy-act-label', { 'hy-act-label--hidden': saving }]">{{ props.confirm }}</span>
            <span :class="['hy-act-label', { 'hy-act-label--hidden': !saving }]" aria-hidden="true">Saving…</span>
          </span>
        </button>
      </div>
    </form>
  </div>
</template>
