<script setup lang="ts">
import { nameOf, type Block, type TreeNode } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { plainClick } from "../app";
import { firstNavigation, gestureOf, PageIndex, problemsAbout, useView } from "../context";
import { decorClasses, decorations } from "../decor";
import { blockProps, columns, type Column } from "../vocab";
import ActionBar from "./ActionBar.vue";
import FieldValue from "./FieldValue.vue";
import HyIcon from "./HyIcon.vue";
import MarkupHead from "./MarkupHead.vue";

/**
 * The `table@1` lens: rows (row@1 or entry@1) under the page's `columns`
 * prop, with optional group headings. The title is a real link to the
 * row's first navigation action. With bulk actions on the page, rows have
 * checkboxes. When a drop action with a `before` input applies, rows have
 * a drag handle to order them by hand within or between groups.
 */
const view = useView();
const allCols = computed<Column[]>(() => columns(view.page.value) ?? []);
/* A first column whose cells repeat every row's label is the title column: its heading names the title, and it is not drawn twice. */
const titleCol = computed<Column | null>(() => {
  const c = allCols.value[0];
  if (!c) return null;
  const rows = view.page.value.blocks;
  return rows.length > 0 && rows.every((b) => (blockProps(b).fields.find((f) => f.field === c.field)?.value ?? "") === nameOf(b)) ? c : null;
});
const cols = computed<Column[]>(() => (titleCol.value ? allCols.value.slice(1) : allCols.value));

type Line = { kind: "group"; node: TreeNode; depth: number; shown: number } | { kind: "row"; block: Block; group: string };

const lines = computed<Line[]>(() => {
  const out: Line[] = [];
  const walk = (n: TreeNode, depth: number, group: string): void => {
    for (const c of n.children) {
      if (c.markup) {
        const at = out.length;
        out.push({ kind: "group", node: c, depth, shown: 0 });
        walk(c, depth + 1, c.markup.id);
        (out[at] as Extract<Line, { kind: "group" }>).shown = out.slice(at).filter((l) => l.kind === "row").length;
      } else if (c.block) out.push({ kind: "row", block: c.block, group });
    }
  };
  walk(view.index.value.root, 0, "");
  return out;
});

const groupDecor = (n: TreeNode) => (n.markup ? decorClasses(decorations("markup", n.markup.kind, n.markup.decor)) : []);
const rowDecor = (b: Block) => decorClasses(decorations("block", b.type, b.decor));
const cell = (b: Block, field: string) => blockProps(b).fields.find((f) => f.field === field);
const fieldActions = (b: Block, field: string) => view.resolver.value.fieldActions(b.id, field);
const problems = (b: Block, field?: string) => problemsAbout(view.problems.value, b.id, field);
const nav = (b: Block) => firstNavigation(view.resolver.value.blockActions(b.id).filter((a) => a.scope.level === "block"));
const href = (b: Block): string | undefined => {
  const a = nav(b);
  const to = a ? view.resolver.value.fill(a, b.id) : null;
  return to ? view.href(to) : undefined;
};
const rowActions = (b: Block) => {
  const n = href(b) ? nav(b) : undefined;
  return view.resolver.value.blockActions(b.id).filter((a) => a !== n);
};
function follow(e: MouseEvent, b: Block): void {
  const a = nav(b);
  if (!a) return;
  e.stopPropagation();
  if (!plainClick(e)) return;
  e.preventDefault();
  view.run(a, { subject: b.id });
}

const selecting = computed(() => view.manyActions.value.length > 0);
const rowIds = computed(() => lines.value.flatMap((l) => (l.kind === "row" ? [l.block.id] : [])));
const allChosen = computed(() => rowIds.value.length > 0 && rowIds.value.every((id) => view.chosen.value.includes(id)));
function toggle(id: string, on: boolean): void {
  const cur = view.chosen.value.filter((x) => x !== id);
  view.chosen.value = on ? [...cur, id] : cur;
}
function toggleAll(on: boolean): void {
  view.chosen.value = on ? rowIds.value.slice(0, 500) : [];
}

/* Manual order. */
const orderAction = (id: string, target: string) => {
  const a = view.resolver.value.dropAction(id, target);
  return a && (a.form ?? []).some((i) => i.name === "before") ? a : null;
};
const orderable = (b: Block): boolean => {
  const r = view.resolver.value;
  return (view.page.value.actions ?? []).some((a) => gestureOf(a) === "drop" && (a.form ?? []).some((i) => i.name === "before") && r.dropTargets(a.id, b.id).length > 0);
};
const dragId = ref("");
const dropAt = ref<{ group: string; before: string } | null>(null);

function rowsOf(group: string): string[] {
  const n = view.index.value.markup.has(group) ? lines.value.find((l) => l.kind === "group" && l.node.markup!.id === group) : null;
  return n && n.kind === "group" ? PageIndex.blocksIn(n.node).map((b) => b.id) : [];
}
function dragStart(e: DragEvent, b: Block): void {
  dragId.value = b.id;
  e.dataTransfer?.setData("text/plain", b.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
}
function overRow(e: DragEvent, b: Block, group: string): void {
  if (!dragId.value || !group || !orderAction(dragId.value, group)) return;
  e.preventDefault();
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const list = rowsOf(group);
  const before = e.clientY < r.top + r.height / 2 ? b.id : (list[list.indexOf(b.id) + 1] ?? "");
  dropAt.value = { group, before };
}
function overGroup(e: DragEvent, group: string): void {
  if (!dragId.value || !orderAction(dragId.value, group)) return;
  e.preventDefault();
  dropAt.value = { group, before: rowsOf(group)[0] ?? "" };
}
function dragEnd(): void {
  dragId.value = "";
  dropAt.value = null;
}
function drop(e: DragEvent): void {
  const id = dragId.value;
  const at = dropAt.value;
  dragEnd();
  if (!id || !at) return;
  e.preventDefault();
  const a = orderAction(id, at.group);
  if (!a) return;
  const list = rowsOf(at.group);
  const before = at.before === id ? (list[list.indexOf(id) + 1] ?? "") : at.before;
  view.run(a, { subject: id, target: at.group, values: { before } });
}
const marks = (b: Block, group: string): Record<string, boolean> => ({
  "hy-drop-top": !!dropAt.value && dropAt.value.group === group && dropAt.value.before === b.id && dragId.value !== b.id,
});
</script>

<template>
  <div class="hy-lens hy-table-wrap">
    <table class="hy-table">
      <thead>
        <tr>
          <th v-if="selecting" class="hy-col-check" scope="col">
            <input type="checkbox" :checked="allChosen" aria-label="Select all" @change="toggleAll(($event.target as HTMLInputElement).checked)" />
          </th>
          <th scope="col" class="hy-col-title">{{ titleCol ? titleCol.label || titleCol.field : "Title" }}</th>
          <th v-for="c in cols" :key="c.field" scope="col" :class="`hy-align--${c.align}`">{{ c.label || c.field }}</th>
          <th scope="col" class="hy-col-actions"><span class="hy-visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody @drop="drop" @dragend="dragEnd">
        <template v-for="(l, i) in lines" :key="l.kind === 'row' ? l.block.id : (l.node.markup?.id ?? i)">
          <tr
            v-if="l.kind === 'group' && l.node.markup"
            :class="['hy-table-group', ...groupDecor(l.node)]"
            :data-depth="l.depth"
            @dragover="overGroup($event, l.node.markup.id)"
          >
            <th :colspan="cols.length + (selecting ? 3 : 2)" scope="rowgroup">
              <MarkupHead :markup="l.node.markup" :shown="l.shown" :level="3" />
            </th>
          </tr>
          <tr
            v-else-if="l.kind === 'row'"
            :class="[
              'hy-row',
              `hy-tone--${blockProps(l.block).tone}`,
              ...rowDecor(l.block),
              marks(l.block, l.group),
              {
                'hy-selected': view.selected.value === l.block.id,
                'hy-busy': view.busy.value.includes(l.block.id),
                'hy-chosen': view.chosen.value.includes(l.block.id),
                'hy-drag-source': dragId === l.block.id,
              },
            ]"
            tabindex="0"
            :data-hy-block="l.block.id"
            @focus="view.selected.value = l.block.id"
            @click="($event.currentTarget as HTMLElement).focus()"
            @dragover="overRow($event, l.block, l.group)"
          >
            <td v-if="selecting" class="hy-col-check">
              <input
                type="checkbox"
                :checked="view.chosen.value.includes(l.block.id)"
                :aria-label="`Select ${nameOf(l.block)}`"
                @click.stop
                @change="toggle(l.block.id, ($event.target as HTMLInputElement).checked)"
              />
            </td>
            <th scope="row" class="hy-col-title">
              <span
                v-if="orderable(l.block)"
                class="hy-drag-handle"
                draggable="true"
                :aria-label="`Move ${nameOf(l.block)}`"
                @dragstart="dragStart($event, l.block)"
              ><HyIcon name="grip-vertical" :size="14" /></span>
              <span v-if="blockProps(l.block).key" class="hy-key">{{ blockProps(l.block).key }}</span>
              <a v-if="href(l.block)" class="hy-title-link" :href="href(l.block)" @click="follow($event, l.block)">{{ nameOf(l.block) }}</a>
              <span v-else>{{ nameOf(l.block) }}</span>
              <span v-for="bd in blockProps(l.block).badges" :key="bd" class="hy-badge">{{ bd }}</span>
              <span v-for="(p, j) in problems(l.block)" :key="j" class="hy-block-problem" role="alert">{{ p.detail || p.code }}</span>
            </th>
            <td v-for="c in cols" :key="c.field" :class="`hy-align--${c.align}`" :data-field="c.field">
              <FieldValue :value="cell(l.block, c.field)?.value ?? ''" :color="blockProps(l.block).colors[c.field]" />
              <ActionBar :actions="fieldActions(l.block, c.field)" :perf="{ subject: l.block.id, field: c.field }" small :label="c.label" />
              <span v-for="(p, j) in problems(l.block, c.field)" :key="j" class="hy-field-problem" role="alert">{{ p.detail || p.code }}</span>
            </td>
            <td class="hy-row-actions">
              <ActionBar :actions="rowActions(l.block)" :perf="{ subject: l.block.id }" small />
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>
