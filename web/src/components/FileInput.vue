<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { useApp } from "../app";

/**
 * A `file` input (design 5): the chosen file uploads at once to the
 * server's upload endpoint; the value is the upload id. While it uploads
 * the form cannot be sent, because the value is still empty.
 */
const props = defineProps<{ id: string; name: string; required?: boolean; modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [v: string]; busy: [on: boolean] }>();
const app = useApp();
const fileName = ref("");
const state = ref<"idle" | "uploading" | "done" | "failed">("idle");
let ctl: AbortController | null = null;

async function picked(e: Event): Promise<void> {
  const f = (e.target as HTMLInputElement).files?.[0];
  emit("update:modelValue", "");
  if (!f) return;
  fileName.value = f.name;
  if (!app.files) {
    state.value = "failed";
    return;
  }
  ctl?.abort();
  const c = new AbortController();
  ctl = c;
  state.value = "uploading";
  emit("busy", true);
  try {
    const id = await app.files.upload(f, c.signal);
    if (c.signal.aborted) return;
    emit("update:modelValue", id);
    state.value = "done";
  } catch {
    if (!c.signal.aborted) state.value = "failed";
  } finally {
    if (ctl === c) emit("busy", false);
  }
}

onBeforeUnmount(() => ctl?.abort());
</script>

<template>
  <div class="hy-file-input">
    <input :id="props.id" type="file" :name="props.name" :required="props.required && !props.modelValue" @change="picked" />
    <span v-if="state === 'uploading'" class="hy-muted" role="status">Uploading {{ fileName }}…</span>
    <span v-else-if="state === 'done'" class="hy-file-done" role="status">Uploaded {{ fileName }}</span>
    <span v-else-if="state === 'failed'" class="hy-field-problem" role="alert">Upload of {{ fileName }} failed.</span>
  </div>
</template>
