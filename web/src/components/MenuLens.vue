<script setup lang="ts">
import { canonical, nameOf, type TreeNode } from "@sourcehaven/halyard";
import { computed, inject, ref } from "vue";
import { sideFooterKey, useView } from "../context";
import { T } from "../vocab";
import ActionBar from "./ActionBar.vue";
import BlockNode from "./BlockNode.vue";
import HyIcon from "./HyIcon.vue";

/**
 * The `menu@1` lens: a sidebar (vocabulary 11.1). The switcher and the
 * presence row come first, with the page actions in a menu next to the
 * switcher; then each section as a headed list of entries.
 */
const view = useView();
const roots = computed(() => view.index.value.root.children);
const lead = computed(() => roots.value.filter((n) => n.block));
const switcher = computed(() => lead.value.filter((n) => canonical(n.block!.type) === T.switch));
const others = computed(() => lead.value.filter((n) => canonical(n.block!.type) !== T.switch));
const allSections = computed(() => roots.value.filter((n) => n.markup));
/* An unlabelled last section is the sidebar footer (Settings, About, the user), pinned at the bottom as in the SPA. */
const footer = computed(() => {
  const list = allSections.value;
  const last = list[list.length - 1];
  return list.length > 1 && last && !last.markup!.label ? last : null;
});
const sections = computed(() => allSections.value.filter((n) => n !== footer.value));
const actions = computed(() => view.resolver.value.pageActions());
const perf = computed(() => (view.page.value.subject ? { subject: view.page.value.subject } : {}));
const open = ref(false);
const footerTarget = inject(sideFooterKey, "");
const items = (n: TreeNode): TreeNode[] => n.children;
</script>

<template>
  <nav class="hy-lens hy-menu-lens" :aria-label="view.page.value.title">
    <div class="hy-menu-head">
      <BlockNode v-for="n in switcher" :key="n.block!.id" :block="n.block!" />
      <span v-if="!switcher.length" class="hy-menu-title">{{ view.page.value.title }}</span>
      <div v-if="actions.length" class="hy-menu hy-menu-actions">
        <button type="button" class="hy-icon-button" :aria-expanded="open" aria-haspopup="true" aria-label="More" @click="open = !open">
          <HyIcon name="plus" />
        </button>
        <div v-if="open" class="hy-menu-list" @click="open = false" @keydown.esc="open = false">
          <ActionBar :actions="actions" :perf="perf" small label="Page actions" />
        </div>
      </div>
    </div>
    <div v-for="n in others" :key="n.block!.id" class="hy-menu-lead">
      <BlockNode :block="n.block!" />
    </div>
    <div class="hy-menu-sections">
      <section v-for="s in sections" :key="s.markup!.id" class="hy-menu-group" :data-hy-markup="s.markup!.id">
        <h2 v-if="s.markup!.label" class="hy-menu-group-head">{{ nameOf(s.markup!) }}</h2>
        <ActionBar :actions="view.resolver.value.markupActions(s.markup!.id)" :perf="{ subject: s.markup!.id }" small />
        <template v-for="c in items(s)" :key="c.block?.id ?? c.markup?.id">
          <BlockNode v-if="c.block" :block="c.block" />
        </template>
      </section>
    </div>
    <Teleport v-if="footer" :to="footerTarget || 'body'" :disabled="!footerTarget" defer>
    <section class="hy-menu-group hy-menu-footer" :data-hy-markup="footer.markup!.id">
      <ActionBar :actions="view.resolver.value.markupActions(footer.markup!.id)" :perf="{ subject: footer.markup!.id }" small />
      <template v-for="c in items(footer)" :key="c.block?.id ?? c.markup?.id">
        <BlockNode v-if="c.block" :block="c.block" />
      </template>
    </section>
    </Teleport>
  </nav>
</template>
