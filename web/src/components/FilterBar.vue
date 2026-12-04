<script setup lang="ts">
defineOptions({ name: "FilterBar" });
import type { Action, Input, Performance } from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, reactive, ref, useId, watch } from "vue";
import { initialValue, useView } from "../context";
import HyIcon from "./HyIcon.vue";

/**
 * Draws the page's query forms (core 6.5.1) as a filter bar under the page
 * header, as the SPA's search box and filter selects. A choice, date or
 * checkbox applies at once; text applies after a pause in typing or on
 * Enter. Applying opens the query path in place of this screen. A value
 * the user is editing is kept when the page updates.
 */
const props = withDefaults(
  defineProps<{
    actions: Action[];
    perf?: Performance;
    part?: "all" | "search" | "filters";
    /** Inputs another control draws, as `actionId/inputName`, such as a table's sort. */
    hide?: string[];
    /** Draws the filters behind a "Filter" button, as the SPA's list page. */
    popover?: boolean;
  }>(),
  { perf: () => ({}), part: "all", hide: () => [], popover: false },
);
const view = useView();
const uid = useId();

type Values = Record<string, unknown>;
const values = reactive<Record<string, Values>>({});
const editing = ref("");
let timer: ReturnType<typeof setTimeout> | null = null;

function sync(): void {
  for (const a of props.actions) {
    const cur = (values[a.id] ??= {});
    for (const i of a.form ?? []) if (editing.value !== `${a.id}/${i.name}`) cur[i.name] = initialValue(i);
  }
}
watch(() => props.actions, sync, { immediate: true, deep: true });

function apply(a: Action): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const out: Values = {};
  for (const i of a.form ?? []) {
    const v = values[a.id]?.[i.name];
    out[i.name] = i.type === "number" ? (v === "" || v === undefined ? "" : String(v)) : v;
  }
  view.run(a, { ...props.perf, values: out });
}

function typed(a: Action): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => apply(a), 350);
}

function toggle(a: Action, i: Input, value: string, on: boolean): void {
  const cur = (values[a.id]![i.name] as string[]) ?? [];
  values[a.id]![i.name] = on ? [...cur, value] : cur.filter((v) => v !== value);
  apply(a);
}

const isText = (i: Input): boolean => !["choice", "multichoice", "boolean", "date", "number"].includes(i.type);
/* As in the SPA: the search box sits in the header, the other filters in a row under it. */
const partOf = (i: Input): boolean => props.part === "all" || (props.part === "search") === isText(i);
const formsAll = computed(() => props.actions.filter((a) => (a.form ?? []).some((i) => partOf(i) && !props.hide.includes(`${a.id}/${i.name}`))));
const forms = formsAll;
const shownIn = (a: Action) => (a.form ?? []).filter((i) => partOf(i) && !props.hide.includes(`${a.id}/${i.name}`));
const filterKey = computed(() => props.actions.find((a) => a.key)?.key ?? "");
onBeforeUnmount(() => timer && clearTimeout(timer));
</script>

<template>
  <details v-if="forms.length && props.popover" class="hy-filter-popover">
    <summary class="hy-act"><HyIcon name="plus" :size="14" />Filter<kbd v-if="filterKey" aria-hidden="true">{{ filterKey }}</kbd></summary>
    <div class="hy-filter-popover-body">
      <FilterBar :actions="props.actions" :perf="props.perf" part="filters" :hide="props.hide" />
    </div>
  </details>
  <div v-else-if="forms.length" :class="['hy-filter-bar', `hy-filter-bar--${props.part}`]" role="search">
    <form
      v-for="a in forms"
      :key="a.id"
      class="hy-filter-form"
      :data-action="a.id"
      :aria-label="a.label"
      @submit.prevent="apply(a)"
    >
      <template v-for="i in shownIn(a)" :key="i.name">
        <label v-if="isText(i)" class="hy-search-box">
          <HyIcon name="search" />
          <span class="hy-visually-hidden">{{ i.label }}</span>
          <input
            v-model="values[a.id]![i.name] as string"
            type="search"
            :name="i.name"
            :placeholder="i.label"
            @focus="editing = `${a.id}/${i.name}`"
            @blur="editing = ''"
            @input="typed(a)"
          />
        </label>
        <div v-else-if="i.type === 'boolean'" class="hy-filter-field hy-filter-field--check">
          <label><input v-model="values[a.id]![i.name]" type="checkbox" :name="i.name" @change="apply(a)" /> {{ i.label }}</label>
        </div>
        <details v-else-if="i.type === 'multichoice'" class="hy-filter-field hy-filter-multi">
          <summary>
            <span class="hy-filter-label">{{ i.label }}</span>
            <span class="hy-filter-value">{{ ((values[a.id]![i.name] as string[]) ?? []).length || "All" }}</span>
          </summary>
          <div class="hy-filter-menu">
            <label v-for="c in i.choices ?? []" :key="c.value">
              <input
                type="checkbox"
                :checked="((values[a.id]![i.name] as string[]) ?? []).includes(c.value)"
                @change="toggle(a, i, c.value, ($event.target as HTMLInputElement).checked)"
              />
              {{ c.label }}
            </label>
          </div>
        </details>
        <div v-else class="hy-filter-field">
          <label class="hy-filter-label" :for="`${uid}-${a.id}-${i.name}`">{{ i.label }}</label>
          <select
            v-if="i.type === 'choice'"
            :id="`${uid}-${a.id}-${i.name}`"
            v-model="values[a.id]![i.name]"
            :name="i.name"
            @change="apply(a)"
          >
            <option v-if="!i.required" value="">All</option>
            <option v-for="c in i.choices ?? []" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
          <input
            v-else
            :id="`${uid}-${a.id}-${i.name}`"
            v-model="values[a.id]![i.name]"
            :type="i.type"
            :name="i.name"
            @change="apply(a)"
          />
        </div>
      </template>
    </form>
  </div>
</template>
