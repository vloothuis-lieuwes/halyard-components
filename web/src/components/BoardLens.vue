<script setup lang="ts">
import { nameOf, sameType, type TreeNode } from "@sourcehaven/halyard";
import { computed, ref, watch } from "vue";
import { gestureOf, PageIndex, useView } from "../context";
import { decorations } from "../decor";
import { decodeBoardV1, markupProps, T } from "../vocab";
import BlockNode from "./BlockNode.vue";
import DecorBox from "./DecorBox.vue";
import MarkupHead from "./MarkupHead.vue";

/**
 * The `board@1` lens: lanes of cards, optionally in swimlane groups, side
 * by side or, with `layout: wall`, wrapped as a grid of panels. Dragging a
 * card highlights only the lanes it may drop on. When the drop action has
 * a `before` input, the card lands where it is dropped (manual order). A
 * `collapsed` lane is a narrow strip until the user opens it. With bulk
 * actions on the page, each card has a checkbox.
 */
const view = useView();
const wall = computed(() => decodeBoardV1(view.page.value.props ?? {}).value.layout === "wall");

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

/* Collapsed lanes: the user's choice per lane, reset when the server changes the prop. */
const opened = ref<Record<string, boolean>>({});
const seen: Record<string, boolean> = {};
watch(
  () => view.page.value.markup ?? [],
  (ms) => {
    for (const m of ms) {
      if (!sameType(m.kind, T.lane)) continue;
      const c = markupProps(m).collapsed;
      if (seen[m.id] !== undefined && seen[m.id] !== c) delete opened.value[m.id];
      seen[m.id] = c;
    }
  },
  { immediate: true },
);
const collapsed = (l: TreeNode): boolean => !!l.markup && markupProps(l.markup).collapsed && !opened.value[l.markup.id];

const dragId = ref("");
const over = ref("");
const before = ref<string | null>(null);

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
const selecting = computed(() => view.manyActions.value.length > 0);

function toggleChosen(id: string, on: boolean): void {
  const cur = view.chosen.value.filter((x) => x !== id);
  view.chosen.value = on ? [...cur, id] : cur;
}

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
  before.value = null;
}

function enter(e: DragEvent, lane: string): void {
  if (!allowed.value.has(lane)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  if (over.value !== lane) before.value = null;
  over.value = lane;
}

/** Tracks which card the dragged card would land before, from the pointer's place on a card. */
function overCard(e: DragEvent, lane: TreeNode, id: string): void {
  if (!lane.markup || !allowed.value.has(lane.markup.id)) return;
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const list = cards(lane).map((b) => b.id);
  const i = list.indexOf(id);
  before.value = e.clientY < r.top + r.height / 2 ? id : (list[i + 1] ?? "");
  over.value = lane.markup.id;
}

function leave(e: DragEvent, lane: string): void {
  const to = e.relatedTarget as Node | null;
  if (to && (e.currentTarget as HTMLElement).contains(to)) return;
  if (over.value === lane) {
    over.value = "";
    before.value = null;
  }
}

function drop(e: DragEvent, lane: TreeNode): void {
  const id = dragId.value;
  const laneId = lane.markup?.id ?? "";
  const ok = allowed.value.has(laneId);
  let b = before.value;
  end();
  if (!id || !ok) return;
  e.preventDefault();
  const action = view.resolver.value.dropAction(id, laneId);
  if (!action) return;
  const ordered = (action.form ?? []).some((i) => i.name === "before");
  if (!ordered) {
    view.run(action, { subject: id, target: laneId });
    return;
  }
  const list = cards(lane).map((x) => x.id);
  if (b === null) b = "";
  if (b === id) b = list[list.indexOf(id) + 1] ?? "";
  view.run(action, { subject: id, target: laneId, values: { before: b } });
}
</script>

<template>
  <div :class="['hy-lens', 'hy-board', { 'hy-dragging': dragId, 'hy-board--wall': wall }]">
    <DecorBox v-for="(r, i) in rows" :key="r.group?.markup?.id ?? `row${i}`" :items="decor(r.group)">
    <section class="hy-swim" :data-hy-group="r.group?.markup?.id">
      <MarkupHead v-if="r.group?.markup" :markup="r.group.markup" :shown="cards(r.group).length" :level="2" />
      <div class="hy-lanes">
        <DecorBox v-for="l in r.lanes" :key="l.markup?.id" :items="decor(l)">
        <button
          v-if="collapsed(l)"
          type="button"
          :class="['hy-lane', 'hy-lane--collapsed', `hy-tone--${markupProps(l.markup!).tone}`]"
          :data-hy-lane="l.markup!.id"
          :aria-label="`Open ${nameOf(l.markup!)}`"
          @click="opened = { ...opened, [l.markup!.id]: true }"
        >
          <span class="hy-tone-dot" aria-hidden="true" />
          <span class="hy-lane-strip-label">{{ nameOf(l.markup!) }}</span>
          <span v-if="markupProps(l.markup!).count >= 0" class="hy-count">{{ markupProps(l.markup!).count }}</span>
          <span v-if="markupProps(l.markup!).summary" class="hy-lane-summary">{{ markupProps(l.markup!).summary }}</span>
          <span hidden><span v-for="b in cards(l)" :key="b.id">{{ nameOf(b) }}</span></span>
        </button>
        <section
          v-else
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
          @drop="drop($event, l)"
        >
          <div class="hy-lane-head">
            <MarkupHead v-if="l.markup" :markup="l.markup" :shown="cards(l).length" :level="r.group ? 3 : 2" />
            <button
              v-if="l.markup && markupProps(l.markup).collapsed"
              type="button"
              class="hy-icon-button hy-lane-fold"
              :aria-label="`Collapse ${nameOf(l.markup)}`"
              @click="opened = { ...opened, [l.markup.id]: false }"
            >‹</button>
          </div>
          <div class="hy-lane-cards">
            <div
              v-for="b in cards(l)"
              :key="b.id"
              :class="[
                'hy-card-slot',
                {
                  'hy-busy': view.busy.value.includes(b.id),
                  'hy-drag-source': dragId === b.id,
                  'hy-drop-before': over === l.markup?.id && before === b.id && dragId !== b.id,
                  'hy-chosen': view.chosen.value.includes(b.id),
                },
              ]"
              :draggable="draggable(b.id)"
              @dragstart="start($event, b.id)"
              @dragover="overCard($event, l, b.id)"
              @dragend="end"
            >
              <label v-if="selecting" class="hy-choose">
                <input
                  type="checkbox"
                  :checked="view.chosen.value.includes(b.id)"
                  :aria-label="`Select ${nameOf(b)}`"
                  @change="toggleChosen(b.id, ($event.target as HTMLInputElement).checked)"
                />
              </label>
              <BlockNode :block="b" menu />
            </div>
            <div v-if="over === l.markup?.id && before === ''" class="hy-drop-end" aria-hidden="true" />
          </div>
        </section>
        </DecorBox>
      </div>
    </section>
    </DecorBox>
  </div>
</template>
