<script setup lang="ts">
import { tagOf } from "../format";
import type { FieldColorName } from "../vocab";

/**
 * A field value: plain text, or with a `fieldColors` colour a coloured tag
 * like the SPA's badges (see tagOf).
 */
const props = defineProps<{ value: string; color?: FieldColorName | undefined }>();
</script>

<template>
  <span
    v-if="props.color && props.value"
    :class="['hy-field-value', 'hy-tag', `hy-tag--${tagOf(props.color)}`]"
    :data-color="props.color"
  >{{ props.value }}</span>
  <span v-else class="hy-field-value">{{ props.value }}</span>
</template>
