<script setup lang="ts">
import { useView } from "../context";
import LinkList from "./LinkList.vue";
import OutlineNodes from "./OutlineNodes.vue";

/** The `list` lens: the outline with tones, badges and actions. Every page can be drawn with it. */
const view = useView();
</script>

<template>
  <div class="hy-lens hy-list">
    <OutlineNodes :nodes="view.index.value.root.children" />
    <LinkList />
  </div>
</template>
