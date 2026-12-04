<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useView } from "../context";
import { cleanLine } from "../format";
import { decodeLogV1 } from "../vocab";

/** A `log@1`: job output in a fixed-width face, a note for dropped lines, a running mark, and the view kept at the end when the user was there. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
const p = computed(() => decodeLogV1(props.block.props).value);
const lines = computed(() => p.value.lines.slice(0, 1000).map(cleanLine));
const box = ref<HTMLElement | null>(null);
let atEnd = true;

function scrolled(): void {
  const el = box.value;
  if (el) atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
}
const toEnd = (): void => {
  if (box.value) box.value.scrollTop = box.value.scrollHeight;
};
watch(lines, async () => {
  const follow = atEnd;
  await nextTick();
  if (follow) toEnd();
});
onMounted(toEnd);
</script>

<template>
  <figure :class="['hy-log', `hy-tone--${p.tone}`]" :data-hy-block="props.block.id" tabindex="0" @focus="view.selected.value = props.block.id">
    <figcaption class="hy-log-head">
      <span class="hy-log-label">{{ nameOf(props.block) }}</span>
      <span v-if="!p.done" class="hy-log-running" role="status"><span class="hy-spinner" aria-hidden="true" />Running</span>
      <span v-else class="hy-log-done">Finished</span>
    </figcaption>
    <pre ref="box" class="hy-log-body" @scroll="scrolled"><span v-if="p.dropped > 0" class="hy-log-dropped">{{ p.dropped }} earlier lines not shown
</span><template v-for="(l, i) in lines" :key="i">{{ l }}
</template></pre>
  </figure>
</template>
