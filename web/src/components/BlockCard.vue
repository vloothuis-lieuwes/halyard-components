<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { plainClick } from "../app";
import { firstNavigation, problemsAbout, useView } from "../context";
import { MarkdownView } from "../markdown";
import { blockProps, typeClass } from "../vocab";
import ActionBar from "./ActionBar.vue";
import FieldValue from "./FieldValue.vue";

/**
 * Draws one block of a type the registry maps here (entry, card, bar, row,
 * header, text) with its tone, badges, fields, text and actions. `menu`
 * puts block actions behind a menu button.
 */
const props = withDefaults(defineProps<{ block: Block; menu?: boolean; showText?: boolean }>(), {
  menu: false,
  showText: true,
});
const view = useView();
const open = ref(false);

const p = computed(() => blockProps(props.block));
const label = computed(() => nameOf(props.block));
const fields = computed(() => p.value.fields.filter((f) => f.value !== "" || f.field));
const allActions = computed(() => view.resolver.value.blockActions(props.block.id));
/* The first navigation action is the title link, so cmd-click opens a new tab; the rest are buttons. */
const nav = computed(() => firstNavigation(allActions.value.filter((a) => a.scope.level === "block")));
const href = computed(() => {
  const to = nav.value ? view.resolver.value.fill(nav.value, props.block.id) : null;
  return to ? view.href(to) : undefined;
});
const blockActions = computed(() => allActions.value.filter((a) => a !== nav.value || !href.value));
function follow(e: MouseEvent): void {
  if (!nav.value) return;
  e.stopPropagation();
  if (!plainClick(e)) return;
  e.preventDefault();
  view.run(nav.value, { subject: props.block.id });
}
const fieldActions = (field: string | undefined) => (field ? view.resolver.value.fieldActions(props.block.id, field) : []);
const problems = computed(() => {
  const shown = new Set(fields.value.map((f) => f.field).filter(Boolean));
  return view.problems.value.filter((pr) => {
    if (pr.subject !== props.block.id) return false;
    const field = pr.path?.startsWith("/fields/") ? pr.path.slice(8) : "";
    return !field || !shown.has(field);
  });
});
const fieldProblems = (field: string | undefined) => (field ? problemsAbout(view.problems.value, props.block.id, field) : []);
const selected = computed(() => view.selected.value === props.block.id);
const perf = computed(() => ({ subject: props.block.id }));

const menuEl = ref<HTMLElement | null>(null);

function outside(e: PointerEvent): void {
  if (!menuEl.value?.contains(e.target as Node)) open.value = false;
}

watch(open, (on) => {
  if (on) document.addEventListener("pointerdown", outside);
  else document.removeEventListener("pointerdown", outside);
});
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <article
    :class="['hy-block', `hy-block--${typeClass(props.block.type)}`, `hy-tone--${p.tone}`, { 'hy-selected': selected, 'hy-has-problem': problems.length }]"
    tabindex="0"
    :data-hy-block="props.block.id"
    :aria-label="label"
    @focus="view.selected.value = props.block.id"
    @click="($event.currentTarget as HTMLElement).focus()"
  >
    <header class="hy-block-head">
      <span class="hy-tone-dot" aria-hidden="true" />
      <span v-if="p.key" class="hy-key">{{ p.key }}</span>
      <a v-if="href" class="hy-title hy-title-link" :href="href" @click="follow">{{ label }}</a>
      <span v-else class="hy-title">{{ label }}</span>
      <span v-for="b in p.badges" :key="b" class="hy-badge">{{ b }}</span>
      <div v-if="props.menu && blockActions.length" class="hy-menu" ref="menuEl">
        <button
          type="button"
          class="hy-menu-button"
          :aria-expanded="open"
          aria-haspopup="true"
          :aria-label="`Actions for ${label}`"
          @click.stop="open = !open"
          @keydown.esc.stop="open = false"
        >
          ⋯
        </button>
        <div v-if="open" class="hy-menu-list" @click="open = false" @keydown.esc.stop="open = false">
          <ActionBar :actions="blockActions" :perf="perf" small />
        </div>
      </div>
    </header>
    <dl v-if="fields.length" class="hy-fields">
      <div
        v-for="f in fields"
        :key="f.field || f.label"
        :class="['hy-field', { 'hy-has-problem': fieldProblems(f.field).length }]"
        :data-field="f.field"
      >
        <dt>{{ f.label }}</dt>
        <dd>
          <FieldValue :value="f.value" :color="f.field ? p.colors[f.field] : undefined" />
          <ActionBar :actions="fieldActions(f.field)" :perf="{ subject: props.block.id, field: f.field }" small :label="f.label" />
          <span v-for="(fp, i) in fieldProblems(f.field)" :key="i" class="hy-field-problem" role="alert">{{ fp.detail || fp.code }}</span>
        </dd>
      </div>
    </dl>
    <template v-if="props.showText">
      <MarkdownView v-if="p.markdown" :source="p.markdown" />
      <p v-else-if="p.text" class="hy-text">{{ p.text }}</p>
    </template>
    <p v-for="(bp, i) in problems" :key="i" class="hy-block-problem" role="alert">{{ bp.detail || bp.code }}</p>
    <ActionBar v-if="!props.menu" :actions="blockActions" :perf="perf" small />
  </article>
</template>
