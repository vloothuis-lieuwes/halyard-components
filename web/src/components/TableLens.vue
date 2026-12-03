<script setup lang="ts">
import { nameOf, type Block, type TreeNode } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { decorClasses, decorations } from "../decor";
import { blockProps, columns, type Column } from "../vocab";
import ActionBar from "./ActionBar.vue";
import MarkupHead from "./MarkupHead.vue";

/** The `table@1` lens: rows (row@1 or entry@1) under the page's `columns` prop, with optional group headings. */
const view = useView();
const cols = computed<Column[]>(() => columns(view.page.value) ?? []);

type Line = { kind: "group"; node: TreeNode; depth: number; shown: number } | { kind: "row"; block: Block };

const lines = computed<Line[]>(() => {
  const out: Line[] = [];
  const walk = (n: TreeNode, depth: number): void => {
    for (const c of n.children) {
      if (c.markup) {
        const at = out.length;
        out.push({ kind: "group", node: c, depth, shown: 0 });
        walk(c, depth + 1);
        (out[at] as Extract<Line, { kind: "group" }>).shown = out.slice(at).filter((l) => l.kind === "row").length;
      } else if (c.block) out.push({ kind: "row", block: c.block });
    }
  };
  walk(view.index.value.root, 0);
  return out;
});

/* A table row cannot be wrapped in a box, so a decoration colours the row itself: the group's heading row, or the row of a block. */
const groupDecor = (n: TreeNode) => (n.markup ? decorClasses(decorations("markup", n.markup.kind, n.markup.decor)) : []);
const rowDecor = (b: Block) => decorClasses(decorations("block", b.type, b.decor));
const cell = (b: Block, field: string) => blockProps(b).fields.find((f) => f.field === field);
const fieldActions = (b: Block, field: string) => view.resolver.value.fieldActions(b.id, field);
const problems = (b: Block, field?: string) => problemsAbout(view.problems.value, b.id, field);
</script>

<template>
  <div class="hy-lens hy-table-wrap">
    <table class="hy-table">
      <thead>
        <tr>
          <th scope="col">Title</th>
          <th v-for="c in cols" :key="c.field" scope="col" :class="`hy-align--${c.align}`">{{ c.label || c.field }}</th>
          <th scope="col"><span class="hy-visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <template v-for="(l, i) in lines" :key="l.kind === 'row' ? l.block.id : (l.node.markup?.id ?? i)">
          <tr v-if="l.kind === 'group' && l.node.markup" :class="['hy-table-group', ...groupDecor(l.node)]" :data-depth="l.depth">
            <th :colspan="cols.length + 2" scope="rowgroup">
              <MarkupHead :markup="l.node.markup" :shown="l.shown" :level="3" />
            </th>
          </tr>
          <tr
            v-else-if="l.kind === 'row'"
            :class="['hy-row', `hy-tone--${blockProps(l.block).tone}`, ...rowDecor(l.block), { 'hy-selected': view.selected.value === l.block.id, 'hy-busy': view.busy.value.includes(l.block.id) }]"
            tabindex="0"
            :data-hy-block="l.block.id"
            @focus="view.selected.value = l.block.id"
            @click="($event.currentTarget as HTMLElement).focus()"
          >
            <th scope="row">
              <span class="hy-tone-dot" aria-hidden="true" />
              {{ nameOf(l.block) }}
              <span v-for="(p, j) in problems(l.block)" :key="j" class="hy-block-problem" role="alert">{{ p.detail || p.code }}</span>
            </th>
            <td v-for="c in cols" :key="c.field" :class="`hy-align--${c.align}`" :data-field="c.field">
              <span class="hy-field-value">{{ cell(l.block, c.field)?.value ?? "" }}</span>
              <ActionBar :actions="fieldActions(l.block, c.field)" :perf="{ subject: l.block.id, field: c.field }" small :label="c.label" />
              <span v-for="(p, j) in problems(l.block, c.field)" :key="j" class="hy-field-problem" role="alert">{{ p.detail || p.code }}</span>
            </td>
            <td class="hy-row-actions">
              <ActionBar :actions="view.resolver.value.blockActions(l.block.id)" :perf="{ subject: l.block.id }" small />
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>
