<script setup lang="ts">
import { nameOf, type Block } from "@sourcehaven/halyard";
import { computed, inject } from "vue";
import { tileTitleKey, useView } from "../context";
import { decodeMetricV1 } from "../vocab";
import ActionBar from "./ActionBar.vue";

/** A `metric@1`: the value large, the unit after it and the delta beside it, all as the server formatted them. */
const props = defineProps<{ block: Block; menu?: boolean; showText?: boolean }>();
const view = useView();
/* A label that repeats the tile title is left out, as in the SPA. */
const tileTitle = inject(tileTitleKey, "");
const p = computed(() => decodeMetricV1(props.block.props).value);
</script>

<template>
  <div :class="['hy-metric', `hy-tone--${p.tone}`]" tabindex="0" :data-hy-block="props.block.id" @focus="view.selected.value = props.block.id">
    <div v-if="nameOf(props.block) !== tileTitle" class="hy-metric-label">{{ nameOf(props.block) }}</div>
    <div class="hy-metric-line">
      <span class="hy-metric-value">{{ p.value }}</span>
      <span v-if="p.unit" class="hy-metric-unit">{{ p.unit }}</span>
      <span v-if="p.delta" class="hy-metric-delta">{{ p.delta }}</span>
    </div>
    <ActionBar :actions="view.resolver.value.blockActions(props.block.id)" :perf="{ subject: props.block.id }" small />
  </div>
</template>
