<script setup lang="ts">
import { linkName } from "@sourcehaven/halyard";
import { computed } from "vue";
import { useView } from "../context";
import { renders } from "../registry";
import { typeClass } from "../vocab";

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
        :class="['hy-link', `hy-link--${typeClass(l.kind)}`, { 'hy-selected': l.from === view.selected.value || l.to === view.selected.value }]"
      >
        <span class="hy-link-kind">{{ linkName(l) }}</span>
        <span v-if="!renders(l.kind)" class="hy-unsupported-type">unsupported {{ l.kind }}</span>
        {{ view.index.value.title(l.from) }} → {{ view.index.value.title(l.to) }}
      </li>
    </ul>
  </section>
</template>
