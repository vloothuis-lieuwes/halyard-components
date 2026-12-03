<script setup lang="ts">
import { canonical, linkName, validPath, type Link } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { useApp } from "../app";
import { useView } from "../context";
import { renders } from "../registry";
import { decodeDownloadV1, T, typeClass } from "../vocab";
import HyIcon from "./HyIcon.vue";

/**
 * Lists the page's links whose ends are both on the page. With `subject`,
 * only links that touch it. A `download@1` link is a download control
 * named after its `to` block: the client fetches `props.path` with the
 * user's credentials and saves it, never navigating (vocabulary 4). A
 * download with a bad path is left out.
 */
const props = withDefaults(defineProps<{ subject?: string; title?: string }>(), { subject: "", title: "Links" });
const view = useView();
const app = useApp();
const failed = ref("");
const isDownload = (l: Link): boolean => canonical(l.kind) === T.download;
const links = computed(() =>
  (view.page.value.links ?? []).filter((l) => {
    const idx = view.index.value;
    if (!idx.blocks.has(l.from) || !idx.blocks.has(l.to)) return false;
    if (isDownload(l) && !validPath(decodeDownloadV1(l.props).value.path)) return false;
    return !props.subject || l.from === props.subject || l.to === props.subject;
  }),
);
const downloads = computed(() => links.value.filter(isDownload));
const others = computed(() => links.value.filter((l) => !isDownload(l)));

async function download(l: Link): Promise<void> {
  const d = decodeDownloadV1(l.props).value;
  failed.value = "";
  try {
    if (!app.files) throw new Error("no transport");
    await app.files.download(d.path, d.name);
  } catch {
    failed.value = l.id;
  }
}
</script>

<template>
  <section v-if="downloads.length" class="hy-links hy-downloads">
    <h2 class="hy-links-title">Files</h2>
    <ul>
      <li v-for="l in downloads" :key="l.id" class="hy-link hy-link--download">
        <button type="button" class="hy-download" :data-link="l.id" @click="download(l)">
          <HyIcon name="download" :size="14" />{{ view.index.value.title(l.to) }}
        </button>
        <span v-if="failed === l.id" class="hy-field-problem" role="alert">Download failed.</span>
      </li>
    </ul>
  </section>
  <section v-if="others.length" class="hy-links">
    <h2 class="hy-links-title">{{ props.title }}</h2>
    <ul>
      <li
        v-for="l in others"
        :key="l.id"
        :class="['hy-link', `hy-link--${typeClass(l.kind)}`, { 'hy-selected': l.from === view.selected.value || l.to === view.selected.value }]"
      >
        <span class="hy-link-kind">{{ linkName(l) }}</span>
        <span v-if="!renders(l.kind)" class="hy-unsupported-type">unsupported {{ l.kind }}</span>
        {{ view.index.value.title(l.from) }} → {{ view.index.value.title(l.to) }}
      </li>
    </ul>
  </section>
</template>
