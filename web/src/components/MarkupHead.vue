<script setup lang="ts">
import { propTitle, type Markup } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { count, tone } from "../vocab";
import ActionBar from "./ActionBar.vue";

/** A markup heading: title, count, how many items are not on the page, and markup actions. */
const props = withDefaults(defineProps<{ markup: Markup; shown?: number; level?: number }>(), { shown: -1, level: 3 });
const view = useView();
const total = computed(() => count(props.markup.props));
const more = computed(() => (total.value !== null && props.shown >= 0 && total.value > props.shown ? total.value - props.shown : 0));
const actions = computed(() => view.resolver.value.markupActions(props.markup.id));
const problems = computed(() => problemsAbout(view.problems.value, props.markup.id));
const tag = computed(() => `h${Math.min(6, Math.max(2, props.level))}`);
</script>

<template>
  <div
    :class="['hy-mhead', `hy-mhead--${props.markup.kind}`, `hy-tone--${tone(props.markup.props)}`]"
    :data-hy-markup="props.markup.id"
  >
    <component :is="tag" class="hy-mtitle">{{ propTitle(props.markup.props) || props.markup.id }}</component>
    <span v-if="total !== null" class="hy-count" :aria-label="`${total} items`">{{ total }}</span>
    <span v-if="more" class="hy-more">+{{ more }} more</span>
    <ActionBar :actions="actions" :perf="{ subject: props.markup.id }" small :label="propTitle(props.markup.props)" />
    <span v-for="(p, i) in problems" :key="i" class="hy-block-problem" role="alert">{{ p.detail || p.code }}</span>
  </div>
</template>
