<script setup lang="ts">
import { computed } from "vue";
import { useView } from "../context";

/** Lists the page's links whose ends are both on the page. With `subject`, only links that touch it. */
const props = withDefaults(defineProps<{ subject?: string; title?: string }>(), { subject: "", title: "Links" });
const view = useView();
const links = computed(() =>
  (view.page.value.links ?? []).filter((l) => {
    const idx = view.index.value;
    if (!idx.blocks.has(l.from) || !idx.blocks.has(l.to)) return false;
    return !props.subject || l.from === props.subject || l.to === props.subject;
  }),
);
</script>

<template>
  <section v-if="links.length" class="hy-links">
    <h2 class="hy-links-title">{{ props.title }}</h2>
    <ul>
      <li
        v-for="l in links"
        :key="l.id"
        :class="['hy-link', `hy-link--${l.kind}`, { 'hy-selected': l.from === view.selected.value || l.to === view.selected.value }]"
      >
        <span class="hy-link-kind">{{ l.kind }}</span>
        {{ view.index.value.title(l.from) }} → {{ view.index.value.title(l.to) }}
      </li>
    </ul>
  </section>
</template>
