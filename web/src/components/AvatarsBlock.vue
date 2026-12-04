<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed } from "vue";
import { initials } from "../format";
import { decodeAvatarsV1 } from "../vocab";

/** An `avatars@1`: initials of the people present; name and detail on hover or focus; agents marked. At most `max` show, then a count. */
const props = withDefaults(defineProps<{ block: Block; menu?: boolean; showText?: boolean; max?: number }>(), { max: 6 });
const people = computed(() => decodeAvatarsV1(props.block.props).value.people.slice(0, 50));
const shown = computed(() => people.value.slice(0, props.max));
const rest = computed(() => people.value.length - shown.value.length);
const hue = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
</script>

<template>
  <div class="hy-avatars" role="group" :aria-label="nameOf(props.block)" :data-hy-block="props.block.id">
    <span class="hy-visually-hidden">{{ nameOf(props.block) }}</span>
    <span
      v-for="(x, i) in shown"
      :key="i"
      :class="['hy-avatar', { 'hy-avatar--agent': x.agent }]"
      :style="{ '--hy-avatar-hue': hue(x.name) }"
      tabindex="0"
      :title="[x.name, x.detail, x.agent ? 'automated' : ''].filter(Boolean).join(' · ')"
      :aria-label="[x.name, x.detail, x.agent ? 'automated' : ''].filter(Boolean).join(', ')"
    >{{ initials(x.name) }}</span>
    <span v-if="rest > 0" class="hy-avatar hy-avatar--more" :aria-label="`${rest} more`">+{{ rest }}</span>
  </div>
</template>
