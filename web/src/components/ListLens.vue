<script setup lang="ts">
import { useView } from "../context";
import LinkList from "./LinkList.vue";
import OutlineNodes from "./OutlineNodes.vue";

/** The outline: every page can be drawn with it. It is used when the page has no lens, or one this client cannot draw. */
const view = useView();
</script>

<template>
  <div class="hy-lens hy-list">
    <OutlineNodes :nodes="view.index.value.root.children" />
    <LinkList />
  </div>
</template>
