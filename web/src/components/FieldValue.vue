<script setup lang="ts">
import type { FieldColorName } from "../vocab";

/**
 * A field value: plain text, or with a `fieldColors` colour a coloured tag
 * like the SPA's badges. The SPA has eight tag pairs; orange takes amber as
 * in the SPA, indigo takes blue, violet takes purple, pink takes red.
 */
const props = defineProps<{ value: string; color?: FieldColorName | undefined }>();
const TAG: Record<FieldColorName, string> = {
  gray: "grey",
  red: "red",
  orange: "amber",
  amber: "amber",
  yellow: "yellow",
  green: "green",
  teal: "teal",
  blue: "blue",
  indigo: "blue",
  violet: "purple",
  purple: "purple",
  pink: "red",
};
</script>

<template>
  <span
    v-if="props.color && props.value"
    :class="['hy-field-value', 'hy-tag', `hy-tag--${TAG[props.color] ?? 'grey'}`]"
    :data-color="props.color"
  >{{ props.value }}</span>
  <span v-else class="hy-field-value">{{ props.value }}</span>
</template>
