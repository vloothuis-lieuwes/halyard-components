<script setup lang="ts">
import { nameOf, type Action } from "@sourcehaven/halyard";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { isComposer } from "../claims";
import { useView } from "../context";
import { PENDING, useDelayed } from "../delay";
import BlockNode from "./BlockNode.vue";
import MarkupHead from "./MarkupHead.vue";

/**
 * The `thread@1` lens: messages in page order, oldest at the top, group
 * headings such as days, and a composer for a main page action with one
 * longtext input (vocabulary 11.4). It opens at the end of the thread and
 * follows new messages only when the user was at the end.
 */
const view = useView();
const nodes = computed(() => view.index.value.root.children);
const composer = computed<Action | undefined>(() => view.resolver.value.pageActions().find(isComposer));
const text = ref("");
const sending = ref(false);
const saving = useDelayed(sending, PENDING.actionDelayMs, PENDING.actionMinMs);
const box = ref<HTMLElement | null>(null);
let atEnd = true;
const count = computed(() => view.page.value.blocks.length);

function scrolled(): void {
  const el = box.value;
  if (el) atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
}
function toEnd(): void {
  if (box.value) box.value.scrollTop = box.value.scrollHeight;
}
watch(count, async () => {
  const follow = atEnd;
  await nextTick();
  if (follow) toEnd();
});
onMounted(toEnd);

async function send(): Promise<void> {
  const a = composer.value;
  const input = a?.form?.[0];
  if (!a || !input || !text.value.trim() || sending.value) return;
  sending.value = true;
  try {
    const perf = view.page.value.subject ? { subject: view.page.value.subject } : {};
    const out = (await view.submit(a, { ...perf, values: { [input.name]: text.value } })) as { outcome?: string } | undefined;
    if (out?.outcome === "stored") {
      text.value = "";
      atEnd = true;
    }
  } finally {
    sending.value = false;
  }
}
function key(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    void send();
  }
}
</script>

<template>
  <div class="hy-lens hy-thread">
    <div ref="box" class="hy-thread-scroll" @scroll="scrolled">
      <template v-for="n in nodes" :key="n.block?.id ?? n.markup?.id">
        <section v-if="n.markup" class="hy-thread-group" :data-hy-markup="n.markup.id">
          <MarkupHead :markup="n.markup" :level="3" />
          <BlockNode v-for="c in n.children" :key="c.block?.id" :block="c.block!" />
        </section>
        <BlockNode v-else-if="n.block" :block="n.block" />
      </template>
      <p v-if="!nodes.length" class="hy-empty">No messages yet.</p>
    </div>
    <form v-if="composer" class="hy-composer" :data-action="composer.id" @submit.prevent="send">
      <label class="hy-visually-hidden" :for="`composer-${composer.id}`">{{ composer.form![0]!.label }}</label>
      <textarea
        :id="`composer-${composer.id}`"
        v-model="text"
        rows="3"
        :placeholder="composer.form![0]!.label || nameOf({ id: composer.id, label: composer.label })"
        @keydown="key"
      />
      <button type="submit" class="hy-act hy-act--main" :disabled="!text.trim() || sending">
        <span class="hy-act-labels">
          <span :class="['hy-act-label', { 'hy-act-label--hidden': saving }]">{{ composer.label }}</span>
          <span :class="['hy-act-label', { 'hy-act-label--hidden': !saving }]" aria-hidden="true">Saving…</span>
        </span>
      </button>
    </form>
  </div>
</template>
