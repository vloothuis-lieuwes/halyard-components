<script setup lang="ts">
import { sameType, type TreeNode } from "@sourcehaven/halyard";
import { computed, ref } from "vue";
import { gestureOf, PageIndex, useView } from "../context";
import { decorations } from "../decor";
import { markupProps, T } from "../vocab";
import BlockNode from "./BlockNode.vue";
import DecorBox from "./DecorBox.vue";
import MarkupHead from "./MarkupHead.vue";

/** The `board@1` lens: lanes of cards, optionally in swimlane groups. Dragging a card highlights only the lanes it may drop on. */
const view = useView();

interface Row {
  group: TreeNode | null;
  lanes: TreeNode[];
}

const rows = computed<Row[]>(() => {
  const out: Row[] = [];
  for (const n of view.index.value.root.children) {
    if (n.markup && sameType(n.markup.kind, T.group)) {
      out.push({ group: n, lanes: n.children });
      continue;
    }
    const last = out[out.length - 1];
    if (last && !last.group) last.lanes.push(n);
    else out.push({ group: null, lanes: [n] });
  }
  return out;
});

const dragId = ref("");
const over = ref("");

const allowed = computed(() => {
  const id = dragId.value;
  if (!id) return new Set<string>();
  const r = view.resolver.value;
  const drops = (view.page.value.actions ?? []).filter((a) => gestureOf(a) === "drop");
  return new Set(drops.flatMap((a) => r.dropTargets(a.id, id)));
});

const cards = (lane: TreeNode) => PageIndex.blocksIn(lane);
const decor = (n: TreeNode | null) => (n?.markup ? decorations("markup", n.markup.kind, n.markup.decor) : []);
const draggable = (id: string): boolean => {
  const r = view.resolver.value;
  return (view.page.value.actions ?? []).some((a) => gestureOf(a) === "drop" && r.dropTargets(a.id, id).length > 0);
};

function start(e: DragEvent, id: string): void {
  dragId.value = id;
  view.selected.value = id;
  if (e.dataTransfer) {
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  }
}

function end(): void {
  dragId.value = "";
  over.value = "";
}

function enter(e: DragEvent, lane: string): void {
  if (!allowed.value.has(lane)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  over.value = lane;
}

function leave(e: DragEvent, lane: string): void {
  const to = e.relatedTarget as Node | null;
  if (to && (e.currentTarget as HTMLElement).contains(to)) return;
  if (over.value === lane) over.value = "";
}

function drop(e: DragEvent, lane: string): void {
  const id = dragId.value;
  const ok = allowed.value.has(lane);
  end();
  if (!id || !ok) return;
  e.preventDefault();
  const action = view.resolver.value.dropAction(id, lane);
  if (action) view.run(action, { subject: id, target: lane });
}
</script>

<template>
  <div :class="['hy-lens', 'hy-board', { 'hy-dragging': dragId }]">
    <DecorBox v-for="(r, i) in rows" :key="r.group?.markup?.id ?? `row${i}`" :items="decor(r.group)">
    <section class="hy-swim" :data-hy-group="r.group?.markup?.id">
      <MarkupHead v-if="r.group?.markup" :markup="r.group.markup" :shown="cards(r.group).length" :level="2" />
      <div class="hy-lanes">
        <DecorBox v-for="l in r.lanes" :key="l.markup?.id" :items="decor(l)">
        <section
          :class="[
            'hy-lane',
            `hy-tone--${l.markup ? markupProps(l.markup).tone : 'neutral'}`,
            {
              'hy-drop-ok': dragId && allowed.has(l.markup?.id ?? ''),
              'hy-drop-no': dragId && !allowed.has(l.markup?.id ?? ''),
              'hy-drop-over': over === l.markup?.id,
            },
          ]"
          :data-hy-lane="l.markup?.id"
          :aria-dropeffect="dragId && allowed.has(l.markup?.id ?? '') ? 'move' : undefined"
          @dragenter="enter($event, l.markup?.id ?? '')"
          @dragover="enter($event, l.markup?.id ?? '')"
          @dragleave="leave($event, l.markup?.id ?? '')"
          @drop="drop($event, l.markup?.id ?? '')"
        >
          <MarkupHead v-if="l.markup" :markup="l.markup" :shown="cards(l).length" :level="r.group ? 3 : 2" />
          <div class="hy-lane-cards">
            <div
              v-for="b in cards(l)"
              :key="b.id"
              :class="['hy-card-slot', { 'hy-busy': view.busy.value.includes(b.id), 'hy-drag-source': dragId === b.id }]"
              :draggable="draggable(b.id)"
              @dragstart="start($event, b.id)"
              @dragend="end"
            >
              <BlockNode :block="b" menu />
            </div>
          </div>
        </section>
        </DecorBox>
      </div>
    </section>
    </DecorBox>
  </div>
</template>
