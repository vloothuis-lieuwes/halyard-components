<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { useView } from "../context";
import { decodeDiffV1 } from "../vocab";

/** A `diff@1`: the server's hunks in order, inserts underlined and deletes struck through. Markdown shows as source. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const p = computed(() => decodeDiffV1(props.block.props).value);
/* Vocabulary 13: at most 2000 hunks; a cut diff says it is incomplete. */
const hunks = computed(() => p.value.hunks.slice(0, 2000));
const cut = computed(() => p.value.hunks.length > 2000);
</script>

<template>
  <figure class="hy-diff" tabindex="0" :data-hy-block="props.block.id" @focus="view.selected.value = props.block.id">
    <figcaption class="hy-diff-label">{{ nameOf(props.block) }}</figcaption>
    <div :class="['hy-diff-body', { 'hy-diff-body--source': p.format === 'markdown' }]">
      <template v-for="(h, i) in hunks" :key="i">
        <ins v-if="h.op === 'insert'" class="hy-diff-ins">{{ h.text }}</ins>
        <del v-else-if="h.op === 'delete'" class="hy-diff-del">{{ h.text }}</del>
        <span v-else>{{ h.text }}</span>
      </template>
    </div>
    <p v-if="cut" class="hy-diff-cut" role="note">This change is incomplete: only the first 2000 parts are shown.</p>
  </figure>
</template>
