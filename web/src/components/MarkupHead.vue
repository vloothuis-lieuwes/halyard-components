<script setup lang="ts">
import { nameOf, type Markup } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { renders } from "../registry";
import { markupProps, T, typeClass } from "../vocab";
import ActionBar from "./ActionBar.vue";
import ChoiceStart from "./ChoiceStart.vue";

/** A markup heading: label, count, how many items are not on the page, and markup actions. A kind this client does not draw is marked. */
const props = withDefaults(defineProps<{ markup: Markup; shown?: number; level?: number }>(), { shown: -1, level: 3 });
const view = useView();
const mp = computed(() => markupProps(props.markup));
const supported = computed(() => renders(props.markup.kind) && mp.value.known);
const total = computed(() => (mp.value.count >= 0 ? mp.value.count : null));
const more = computed(() => (total.value !== null && props.shown >= 0 && total.value > props.shown ? total.value - props.shown : 0));
const all = computed(() => view.resolver.value.markupActions(props.markup.id));
/* On a section or part, an action that starts with a choice is a select, as the SPA's settings cards. */
const SECTIONS: readonly string[] = [T.part, T.section];
const starts = computed(() =>
  SECTIONS.includes(mp.value.type) ? all.value.filter((a) => a.form?.[0]?.type === "choice" && (a.form[0].choices?.length ?? 0) > 0) : [],
);
const actions = computed(() => all.value.filter((a) => !starts.value.includes(a)));
const problems = computed(() => problemsAbout(view.problems.value, props.markup.id));
const tag = computed(() => `h${Math.min(6, Math.max(2, props.level))}`);
</script>

<template>
  <div
    :class="['hy-mhead', `hy-mhead--${typeClass(props.markup.kind)}`, `hy-tone--${mp.tone}`]"
    :data-hy-markup="props.markup.id"
  >
    <component :is="tag" class="hy-mtitle">{{ nameOf(props.markup) }}</component>
    <span v-if="!supported" class="hy-unsupported-type">unsupported {{ props.markup.kind }}</span>
    <span v-if="total !== null" class="hy-count" :aria-label="`${total} items`">{{ total }}</span>
    <span v-if="more" class="hy-more">+{{ more }} more</span>
    <span v-if="mp.summary" class="hy-lane-summary">{{ mp.summary }}</span>
    <ActionBar :actions="actions" :perf="{ subject: props.markup.id }" small :label="nameOf(props.markup)" />
    <ChoiceStart v-for="a in starts" :key="a.id" :action="a" :perf="{ subject: props.markup.id }" />
    <span v-for="(p, i) in problems" :key="i" class="hy-block-problem" role="alert">{{ p.detail || p.code }}</span>
  </div>
</template>
