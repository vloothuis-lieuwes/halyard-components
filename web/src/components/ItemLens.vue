<script setup lang="ts">
import { nameOf } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { decorations } from "../decor";
import { MarkdownView } from "../markdown";
import { blockProps } from "../vocab";
import ActionBar from "./ActionBar.vue";
import FieldValue from "./FieldValue.vue";
import DecorBox from "./DecorBox.vue";
import ItemNodes from "./ItemNodes.vue";
import LinkList from "./LinkList.vue";

/** The `item@1` lens: a header (header@1 or entry@1), then sections of fields and text, then related items. */
const view = useView();
const header = computed(() => view.page.value.blocks[0]!);
const hp = computed(() => blockProps(header.value));
const decor = computed(() => decorations("block", header.value.type, header.value.decor));
const rest = computed(() => view.index.value.root.children.filter((n) => n.block?.id !== header.value.id));
const fieldActions = (field: string | undefined) => (field ? view.resolver.value.fieldActions(header.value.id, field) : []);
const fieldProblems = (field: string | undefined) => (field ? problemsAbout(view.problems.value, header.value.id, field) : []);
</script>

<template>
  <div class="hy-lens hy-item">
    <DecorBox :items="decor">
    <header
      :class="['hy-item-header', `hy-tone--${hp.tone}`, { 'hy-selected': view.selected.value === header.id }]"
      tabindex="0"
      :data-hy-block="header.id"
      @focus="view.selected.value = header.id"
    >
      <div class="hy-item-eyebrow">
        <span class="hy-tone-dot" aria-hidden="true" />
        <span v-if="hp.key" class="hy-key">{{ hp.key }}</span>
        <span v-for="b in hp.badges" :key="b" class="hy-badge">{{ b }}</span>
      </div>
      <h2 class="hy-item-title">{{ nameOf(header) }}</h2>
      <dl v-if="hp.fields.length" class="hy-fields hy-fields--inline">
        <div v-for="f in hp.fields" :key="f.field || f.label" class="hy-field" :data-field="f.field">
          <dt>{{ f.label }}</dt>
          <dd>
            <FieldValue :value="f.value" :color="f.field ? hp.colors[f.field] : undefined" />
            <ActionBar :actions="fieldActions(f.field)" :perf="{ subject: header.id, field: f.field }" small :label="f.label" />
            <span v-for="(fp, i) in fieldProblems(f.field)" :key="i" class="hy-field-problem" role="alert">{{ fp.detail || fp.code }}</span>
          </dd>
        </div>
      </dl>
      <MarkdownView v-if="hp.markdown" :source="hp.markdown" />
      <p v-else-if="hp.text" class="hy-text">{{ hp.text }}</p>
      <ActionBar :actions="view.resolver.value.blockActions(header.id)" :perf="{ subject: header.id }" />
    </header>
    </DecorBox>
    <ItemNodes :nodes="rest" />
    <LinkList :subject="header.id" title="Related" />
  </div>
</template>
