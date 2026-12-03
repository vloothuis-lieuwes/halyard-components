<script setup lang="ts">
import { computed } from "vue";
import { icons } from "../icons";

/**
 * One glyph of the icon set. The body comes from a closed map of vendored
 * markup keyed by name, never from page data, so v-html is safe here. An
 * unknown name draws nothing but keeps the space.
 */
const props = withDefaults(defineProps<{ name: string; size?: number; label?: string }>(), { size: 16, label: "" });
const body = computed(() => (Object.prototype.hasOwnProperty.call(icons, props.name) ? icons[props.name]! : ""));
</script>

<template>
  <svg
    class="hy-icon"
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    :aria-hidden="props.label ? undefined : true"
    :role="props.label ? 'img' : undefined"
    :aria-label="props.label || undefined"
    v-html="body"
  />
</template>
