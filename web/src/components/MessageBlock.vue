<script setup lang="ts">
import type { Block } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { useView } from "../context";
import { formatAt, initials } from "../format";
import { MarkdownView } from "../markdown";
import { decodeMessageV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";

/** A `message@1`: author, time, the Markdown (or text), an edited mark and reaction chips. Its actions are in a message menu. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const p = computed(() => decodeMessageV1(props.block.props).value);
const actions = computed(() => view.resolver.value.blockActions(props.block.id));
const open = ref(false);
const author = computed(() => p.value.author || props.block.label || "");
</script>

<template>
  <article
    :class="['hy-message', `hy-tone--${p.tone}`, { 'hy-selected': view.selected.value === props.block.id }]"
    tabindex="0"
    :data-hy-block="props.block.id"
    @focus="view.selected.value = props.block.id"
  >
    <span class="hy-avatar" aria-hidden="true">{{ initials(author) }}</span>
    <div class="hy-message-main">
      <header class="hy-message-head">
        <span class="hy-message-author">{{ author }}</span>
        <time v-if="p.at" class="hy-message-at" :datetime="p.at" :title="p.at">{{ formatAt(p.at) }}</time>
        <span v-if="p.edited" class="hy-message-edited">(edited)</span>
        <div v-if="actions.length" class="hy-menu">
          <button type="button" class="hy-menu-button" :aria-expanded="open" aria-haspopup="true" aria-label="Message actions" @click.stop="open = !open">⋯</button>
          <div v-if="open" class="hy-menu-list" @click="open = false">
            <ActionBar :actions="actions" :perf="{ subject: props.block.id }" small />
          </div>
        </div>
      </header>
      <MarkdownView v-if="p.markdown" :source="p.markdown" />
      <p v-else class="hy-message-text">{{ p.text }}</p>
      <ul v-if="p.reactions.length" class="hy-reactions">
        <li v-for="(r, i) in p.reactions" :key="i" :class="['hy-reaction', { 'hy-reaction--mine': r.mine }]" :aria-label="`${r.label} ${r.count}${r.mine ? ', yours' : ''}`">
          {{ r.label }} <span>{{ r.count }}</span>
        </li>
      </ul>
    </div>
  </article>
</template>
