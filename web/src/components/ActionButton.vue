<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { computed } from "vue";
import { useView } from "../context";
import { PENDING, useDelayed } from "../delay";

/**
 * One action button. While its submit runs for more than half a second the
 * label reads "Saving…"; both labels share one grid cell, so the button
 * keeps its width. A navigation action is a real link, so cmd-click opens
 * a new tab.
 */
const props = withDefaults(defineProps<{ action: Action; perf?: Performance; small?: boolean }>(), {
  perf: () => ({}),
  small: false,
});
const view = useView();
const a = computed(() => props.action);
const runningNow = computed(() => view.running.value.includes(a.value.id));
const saving = useDelayed(runningNow, PENDING.actionDelayMs, PENDING.actionMinMs);
const href = computed(() => {
  if (a.value.submit || !a.value.to || a.value.form?.length) return undefined;
  const to = view.resolver.value.fill(a.value, props.perf.subject ?? "", props.perf.target ?? "");
  return to ? view.href(to) : undefined;
});
const cls = computed(() => ["hy-act", `hy-act--${a.value.weight ?? "other"}`, { "hy-act--small": props.small, "hy-act--saving": saving.value }]);

function click(e: MouseEvent): void {
  e.stopPropagation();
  if (href.value && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0)) return;
  e.preventDefault();
  view.run(a.value, props.perf);
}
</script>

<template>
  <a
    v-if="href"
    :href="href"
    :class="cls"
    :title="a.help"
    :aria-keyshortcuts="a.key"
    :data-action="a.id"
    @click="click"
  >
    <span class="hy-act-labels"><span class="hy-act-label">{{ a.label }}</span></span><kbd v-if="a.key" aria-hidden="true">{{ a.key }}</kbd>
  </a>
  <button
    v-else
    type="button"
    :class="cls"
    :title="a.help"
    :disabled="(view.pending.value && !!a.submit) || runningNow"
    :aria-keyshortcuts="a.key"
    :aria-busy="runningNow || undefined"
    :data-action="a.id"
    @click="click"
  >
    <span class="hy-act-labels">
      <span :class="['hy-act-label', { 'hy-act-label--hidden': saving }]">{{ a.label }}</span>
      <span :class="['hy-act-label', { 'hy-act-label--hidden': !saving }]" aria-hidden="true">Saving…</span>
    </span><kbd v-if="a.key" aria-hidden="true">{{ a.key }}</kbd>
  </button>
</template>
