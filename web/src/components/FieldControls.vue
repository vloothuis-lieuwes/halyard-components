<script setup lang="ts">
import type { Action, Performance } from "@sourcehaven/halyard";
import { computed } from "vue";
import { useView } from "../context";
import type { FieldColorName } from "../vocab";
import ActionBar from "./ActionBar.vue";
import FieldValue from "./FieldValue.vue";
import HyIcon from "./HyIcon.vue";

/**
 * A field value and its field actions. As in the SPA, a field action with
 * a one-input form is the value itself: clicking it opens the edit, with a
 * pencil on hover. Other field actions stay buttons.
 */
const props = defineProps<{ value: string; color?: FieldColorName | undefined; actions: Action[]; perf: Performance; label?: string }>();
const view = useView();
const edit = computed(() => props.actions.find((a) => !!a.submit && a.form?.length === 1));
const rest = computed(() => props.actions.filter((a) => a !== edit.value));
</script>

<template>
  <button
    v-if="edit"
    type="button"
    class="hy-field-edit"
    :data-action="edit.id"
    :title="edit.label"
    :aria-label="`${edit.label}: ${props.value || 'empty'}`"
    :aria-keyshortcuts="edit.key"
    :disabled="view.running.value.includes(edit.id)"
    @click.stop="view.run(edit, props.perf)"
  >
    <FieldValue :value="props.value || '—'" :color="props.value ? props.color : undefined" />
    <HyIcon class="hy-field-pencil" name="edit" :size="13" />
  </button>
  <FieldValue v-else :value="props.value" :color="props.color" />
  <ActionBar :actions="rest" :perf="props.perf" small :label="props.label" />
</template>
