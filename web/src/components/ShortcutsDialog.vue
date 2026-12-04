<script setup lang="ts">
import { onMounted, ref } from "vue";

/** The keyboard shortcuts in force: the app's own and the keys of the current page and the side page. */
const props = defineProps<{ keys: { key: string; label: string; group: string }[] }>();
const emit = defineEmits<{ close: [] }>();
const root = ref<HTMLElement | null>(null);
onMounted(() => root.value?.focus());
</script>

<template>
  <div class="hy-dialog-backdrop" @click.self="emit('close')">
    <div ref="root" class="hy-dialog hy-shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" tabindex="-1" @keydown.esc.stop="emit('close')">
      <h2 class="hy-dialog-title">Keyboard shortcuts</h2>
      <dl>
        <template v-for="(k, i) in props.keys" :key="i">
          <dt><kbd>{{ k.key }}</kbd></dt>
          <dd>{{ k.label }} <span class="hy-muted">{{ k.group }}</span></dd>
        </template>
      </dl>
      <div class="hy-dialog-buttons"><button type="button" class="hy-act" @click="emit('close')">Close</button></div>
    </div>
  </div>
</template>
