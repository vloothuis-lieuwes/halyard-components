<script setup lang="ts">
import { propFields, propTitle, type Block, type TreeNode } from "@sourcehaven/halyard";
import { computed } from "vue";
import { problemsAbout, useView } from "../context";
import { columns, tone, type Column } from "../vocab";
import ActionBar from "./ActionBar.vue";
import MarkupHead from "./MarkupHead.vue";

/** The `table` lens: rows under `Page.facets.columns`, with optional group headings. */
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

const cell = (b: Block, field: string) => propFields(b.props).find((f) => f.field === field);
const fieldActions = (b: Block, field: string) => view.resolver.value.fieldActions(b.id, field);
const problems = (b: Block, field?: string) => problemsAbout(view.problems.value, b.id, field);
</script>

<template>
  <div class="hy-lens hy-table-wrap">
    <table class="hy-table">
      <thead>
        <tr>
          <th scope="col">Title</th>
          <th v-for="c in cols" :key="c.field" scope="col" :class="`hy-align--${c.align ?? 'start'}`">{{ c.label || c.field }}</th>
          <th scope="col"><span class="hy-visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <template v-for="(l, i) in lines" :key="l.kind === 'row' ? l.block.id : (l.node.markup?.id ?? i)">
          <tr v-if="l.kind === 'group' && l.node.markup" class="hy-table-group" :data-depth="l.depth">
            <th :colspan="cols.length + 2" scope="rowgroup">
              <MarkupHead :markup="l.node.markup" :shown="l.shown" :level="3" />
            </th>
          </tr>
          <tr
            v-else-if="l.kind === 'row'"
            :class="['hy-row', `hy-tone--${tone(l.block.props)}`, { 'hy-selected': view.selected.value === l.block.id, 'hy-busy': view.busy.value.includes(l.block.id) }]"
            tabindex="0"
            :data-hy-block="l.block.id"
            @focus="view.selected.value = l.block.id"
            @click="($event.currentTarget as HTMLElement).focus()"
          >
            <th scope="row">
              <span class="hy-tone-dot" aria-hidden="true" />
              {{ propTitle(l.block.props) || l.block.id }}
              <span v-for="(p, j) in problems(l.block)" :key="j" class="hy-block-problem" role="alert">{{ p.detail || p.code }}</span>
            </th>
            <td v-for="c in cols" :key="c.field" :class="`hy-align--${c.align ?? 'start'}`" :data-field="c.field">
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
