<script setup lang="ts">
import { ref } from "vue";
import { MarkdownView } from "../markdown";

/** A `longtext` input with `format: markdown`: a source editor with a Write and a Preview tab. */
const props = defineProps<{ id: string; name: string; required?: boolean; modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [v: string] }>();
const tab = ref<"write" | "preview">("write");
</script>

<template>
  <div class="hy-md-input">
    <div class="hy-md-tabs" role="tablist">
      <button type="button" role="tab" :aria-selected="tab === 'write'" @click="tab = 'write'">Write</button>
      <button type="button" role="tab" :aria-selected="tab === 'preview'" @click="tab = 'preview'">Preview</button>
    </div>
    <textarea
      v-show="tab === 'write'"
      :id="props.id"
      :name="props.name"
      :required="props.required"
      :value="props.modelValue"
      rows="8"
      class="hy-md-source"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <div v-if="tab === 'preview'" class="hy-md-preview" role="tabpanel">
      <MarkdownView v-if="props.modelValue.trim()" :source="props.modelValue" />
      <p v-else class="hy-muted">Nothing to preview.</p>
    </div>
  </div>
</template>
