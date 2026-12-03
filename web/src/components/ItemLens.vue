<script setup lang="ts">
import { propFields, propText, propTitle } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { MarkdownView } from "../markdown";
import { badges, key, markdown, tone } from "../vocab";
import ActionBar from "./ActionBar.vue";
import ItemNodes from "./ItemNodes.vue";
import LinkList from "./LinkList.vue";

/** The `item` lens: a header, then sections of fields and text, then related items. */
const view = useView();
const header = computed(() => view.page.value.blocks[0]!);
const hp = computed(() => header.value.props);
const rest = computed(() => view.index.value.root.children.filter((n) => n.block?.id !== header.value.id));
const fieldActions = (field: string | undefined) => (field ? view.resolver.value.fieldActions(header.value.id, field) : []);
const fieldProblems = (field: string | undefined) => (field ? problemsAbout(view.problems.value, header.value.id, field) : []);
</script>

<template>
  <div class="hy-lens hy-item">
    <header
      :class="['hy-item-header', `hy-tone--${tone(hp)}`, { 'hy-selected': view.selected.value === header.id }]"
      tabindex="0"
      :data-hy-block="header.id"
      @focus="view.selected.value = header.id"
    >
      <div class="hy-item-eyebrow">
        <span class="hy-tone-dot" aria-hidden="true" />
        <span v-if="key(hp)" class="hy-key">{{ key(hp) }}</span>
        <span v-for="b in badges(hp)" :key="b" class="hy-badge">{{ b }}</span>
      </div>
      <h2 class="hy-item-title">{{ propTitle(hp) || header.id }}</h2>
      <dl v-if="propFields(hp).length" class="hy-fields hy-fields--inline">
        <div v-for="f in propFields(hp)" :key="f.field || f.label" class="hy-field" :data-field="f.field">
          <dt>{{ f.label }}</dt>
          <dd>
            <span class="hy-field-value">{{ f.value }}</span>
            <ActionBar :actions="fieldActions(f.field)" :perf="{ subject: header.id, field: f.field }" small :label="f.label" />
            <span v-for="(fp, i) in fieldProblems(f.field)" :key="i" class="hy-field-problem" role="alert">{{ fp.detail || fp.code }}</span>
          </dd>
        </div>
      </dl>
      <MarkdownView v-if="markdown(hp)" :source="markdown(hp)" />
      <p v-else-if="propText(hp)" class="hy-text">{{ propText(hp) }}</p>
      <ActionBar :actions="view.resolver.value.blockActions(header.id)" :perf="{ subject: header.id }" />
    </header>
    <ItemNodes :nodes="rest" />
    <LinkList :subject="header.id" title="Related" />
  </div>
</template>
