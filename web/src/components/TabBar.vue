<script setup lang="ts">
import { nameOf, type TreeNode } from "@sourcehaven/halyard";
import { computed, ref, useId } from "vue";
import { useView } from "../context";
import { decodeTabV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";

/**
 * A tab bar of sibling `tab@1` markup (vocabulary 11.5): label and count
 * per tab, one open at a time, the open tab's actions above its panel. The
 * slot draws the open tab. The user's choice holds while that tab exists.
 * `modelValue` lets a parent own the choice.
 */
const props = defineProps<{ tabs: TreeNode[]; modelValue?: string }>();
const emit = defineEmits<{ "update:modelValue": [id: string] }>();
const view = useView();
const uid = useId();
const local = ref(props.modelValue ?? "");
const chosen = computed({
  get: () => props.modelValue ?? local.value,
  set: (v: string) => {
    local.value = v;
    emit("update:modelValue", v);
  },
});
const ids = computed(() => props.tabs.map((t) => t.markup!.id));
const openId = computed(() => {
  if (ids.value.includes(chosen.value)) return chosen.value;
  return props.tabs.find((t) => decodeTabV1(t.markup!.props).value.open)?.markup!.id ?? ids.value[0] ?? "";
});
/* Choosing a closed tab runs its navigation action, if it has one, so the server can fill it (vocabulary 1, 11.5). */
function choose(id: string): void {
  if (id === openId.value) return;
  chosen.value = id;
  const a = view.resolver.value.markupActions(id).find((x) => !x.submit && !!x.to && !x.form?.length);
  if (a) view.run(a, { subject: id });
}
const count = (t: TreeNode): number => decodeTabV1(t.markup!.props).value.count;

function key(e: KeyboardEvent): void {
  const i = ids.value.indexOf(openId.value);
  const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -2;
  if (n < -1) return;
  const id = ids.value[(n + ids.value.length) % ids.value.length]!;
  choose(id);
  e.preventDefault();
  (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-tab="${CSS.escape(id)}"]`)?.focus();
}
</script>

<template>
  <div class="hy-tabs">
    <div class="hy-tab-bar" role="tablist" @keydown="key">
      <button
        v-for="t in props.tabs"
        :id="`${uid}-${t.markup!.id}`"
        :key="t.markup!.id"
        type="button"
        role="tab"
        :class="['hy-tab', { 'hy-tab--open': t.markup!.id === openId }]"
        :aria-selected="t.markup!.id === openId"
        :tabindex="t.markup!.id === openId ? 0 : -1"
        :data-tab="t.markup!.id"
        @click="choose(t.markup!.id)"
      >
        {{ nameOf(t.markup!) }}<span v-if="count(t) >= 0" class="hy-tab-count">{{ count(t) }}</span>
      </button>
    </div>
    <!-- Closed panels stay in the document but hidden, so their state survives a switch and an edit frame. -->
    <div
      v-for="t in props.tabs"
      :key="t.markup!.id"
      v-show="t.markup!.id === openId"
      class="hy-tab-panel"
      role="tabpanel"
      :aria-labelledby="`${uid}-${t.markup!.id}`"
      :data-hy-markup="t.markup!.id"
    >
      <ActionBar :actions="view.resolver.value.markupActions(t.markup!.id)" :perf="{ subject: t.markup!.id }" small :label="nameOf(t.markup!)" />
      <slot :node="t" />
    </div>
  </div>
</template>
