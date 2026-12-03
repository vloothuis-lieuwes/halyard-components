<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { plainClick, useApp } from "../app";
import { useView } from "../context";
import { currentEntry, entryAction } from "../menu";
import { glyph } from "../format";
import { decodeMenuitemV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";
import HyIcon from "./HyIcon.vue";

/**
 * A `menuitem@1`: a sidebar entry with icon, label and badge. It is a real
 * link to its first navigation action, so cmd-click opens a new tab. Its
 * other actions sit in a context menu.
 */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const app = useApp();
const p = computed(() => decodeMenuitemV1(props.block.props).value);
const nav = computed(() => entryAction(view.resolver.value, props.block.id));
const to = computed(() => (nav.value ? view.resolver.value.fill(nav.value, props.block.id) : null));
const href = computed(() => (to.value ? view.href(to.value) : undefined));
const active = computed(() => currentEntry(view.page.value, view.resolver.value, app.current.value) === props.block.id);
const others = computed(() => view.resolver.value.blockActions(props.block.id).filter((a) => a !== nav.value));
const menuOpen = ref(false);

function click(e: MouseEvent): void {
  view.selected.value = props.block.id;
  if (!nav.value || !plainClick(e)) return;
  e.preventDefault();
  view.run(nav.value, { subject: props.block.id });
}
</script>

<template>
  <div class="hy-nav-row" :data-hy-menuitem="props.block.id">
    <a
      :class="['hy-nav-item', `hy-tone--${p.tone}`, { 'hy-nav-item--active': active }]"
      :href="href"
      :aria-current="active ? 'page' : undefined"
      :data-hy-block="props.block.id"
      :aria-keyshortcuts="nav?.key"
      @click="click"
      @focus="view.selected.value = props.block.id"
      @contextmenu="others.length && ($event.preventDefault(), (menuOpen = !menuOpen))"
    >
      <HyIcon class="hy-nav-icon" :name="glyph(p.icon)" />
      <span class="hy-nav-label">{{ nameOf(props.block) }}</span>
      <span v-if="p.badge >= 0" class="hy-nav-badge" :aria-label="`${p.badge}`">
        <span class="hy-nav-badge-dot" aria-hidden="true" />{{ p.badge }}
      </span>
    </a>
    <div v-if="menuOpen && others.length" class="hy-menu-list hy-nav-menu" @click="menuOpen = false" @keydown.esc="menuOpen = false">
      <ActionBar :actions="others" :perf="{ subject: props.block.id }" small />
    </div>
  </div>
</template>
