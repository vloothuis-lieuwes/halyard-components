<script setup lang="ts">
import { canonical, nameOf, type Block } from "@sourcehaven/halyard";
import { computed, provide } from "vue";
import { plainClick } from "../app";
import { firstNavigation, tileTitleKey, useView } from "../context";
import { blockProps, T } from "../vocab";
import BlockNode from "./BlockNode.vue";
import FieldValue from "./FieldValue.vue";

/**
 * The blocks of one dashboard tile. A block label that repeats the tile
 * title is left out (blocks read tileTitleKey). Rows only are drawn as a
 * compact table, as the SPA's table cards: the title column links to the
 * row's navigation action, then one column per field.
 */
const props = defineProps<{ title: string; blocks: Block[] }>();
const view = useView();
provide(tileTitleKey, props.title);

const rows = computed(() => props.blocks.length > 0 && props.blocks.every((b) => canonical(b.type) === T.row));
const columns = computed(() => {
  const seen = new Map<string, string>();
  for (const b of props.blocks)
    for (const f of blockProps(b).fields) if (f.field && !seen.has(f.field) && f.value !== nameOf(b)) seen.set(f.field, f.label || f.field);
  return [...seen].map(([field, label]) => ({ field, label }));
});
const cell = (b: Block, field: string) => blockProps(b).fields.find((f) => f.field === field)?.value ?? "";
const nav = (b: Block) => firstNavigation(view.resolver.value.blockActions(b.id).filter((a) => a.scope.level === "block"));
const href = (b: Block): string | undefined => {
  const a = nav(b);
  const to = a ? view.resolver.value.fill(a, b.id) : null;
  return to ? view.href(to) : undefined;
};
function follow(e: MouseEvent, b: Block): void {
  const a = nav(b);
  if (!a || !plainClick(e)) return;
  e.preventDefault();
  view.run(a, { subject: b.id });
}
</script>

<template>
  <table v-if="rows" class="hy-tile-table">
    <thead>
      <tr>
        <th scope="col">Title</th>
        <th v-for="c in columns" :key="c.field" scope="col">{{ c.label }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="b in props.blocks" :key="b.id" :data-hy-block="b.id" tabindex="0" @focus="view.selected.value = b.id">
        <th scope="row">
          <a v-if="href(b)" class="hy-tile-link" :href="href(b)" @click="follow($event, b)">{{ nameOf(b) }}</a>
          <span v-else>{{ nameOf(b) }}</span>
        </th>
        <td v-for="c in columns" :key="c.field"><FieldValue :value="cell(b, c.field)" :color="blockProps(b).colors[c.field]" /></td>
      </tr>
    </tbody>
  </table>
  <template v-else>
    <BlockNode v-for="b in props.blocks" :key="b.id" :block="b" />
  </template>
</template>
