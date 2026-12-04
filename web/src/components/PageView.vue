<script setup lang="ts">
import {
  bulkActions,
  flatten,
  isBulk,
  isQueryForm,
  MAX_SUBJECTS,
  Resolver,
  tree,
  validate,
  VERSION,
  type Action,
  type Page,
  type Performance,
  type Problem,
} from "@sourcehaven/halyard";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
import { appKey, standaloneServices, type AppServices } from "../app";
import { claimedActions, isSamePageNav, sortInput } from "../claims";
import {
  formFor,
  isNavigation,
  PageIndex,
  TARGET_INPUT,
  viewKey,
  type FormRequest,
  type ViewContext,
} from "../context";
import { lensRenderer, renders } from "../registry";
import { isTabbed } from "../tabs";
import { blockProps, columns, decodeTabV1, effectiveLens, T } from "../vocab";
import { MarkdownView } from "../markdown";
import ActionBar from "./ActionBar.vue";
import FilterBar from "./FilterBar.vue";
import FormDialog from "./FormDialog.vue";
import ListLens from "./ListLens.vue";
import ProblemList from "./ProblemList.vue";
import TabBar from "./TabBar.vue";

/**
 * Draws one page: a header with the title and the page actions, the query
 * forms as a filter bar under it, then the lens the registry has for the
 * page's lens when the page's shape allows it, and otherwise the outline.
 * `forceList` always draws the outline. `bare` leaves out the header, as
 * for the side page. `keys` binds action keys on the document.
 * Navigation goes to `navigate`, or the app services when there are any;
 * submits go to `submit`, which should return the outcome once it is in.
 * A new `focus` object selects its id, as an outcome's `focus` asks.
 */
const props = withDefaults(
  defineProps<{
    page: Page;
    problems?: Problem[];
    warnings?: Problem[];
    pending?: boolean;
    focus?: { id: string } | null;
    submit?: (action: Action, perf: Performance) => Promise<unknown>;
    navigate?: (path: string) => void;
    forceList?: boolean;
    bare?: boolean;
    keys?: boolean;
    services?: AppServices | null;
  }>(),
  {
    problems: () => [],
    warnings: () => [],
    pending: false,
    focus: null,
    submit: undefined,
    navigate: undefined,
    forceList: false,
    bare: false,
    keys: true,
    services: null,
  },
);

const app = props.services ?? inject(appKey, null) ?? standaloneServices((p) => props.navigate?.(p));
if (props.services) provide(appKey, props.services);

const invalid = computed(() => validate(props.page));
const major = (v: string): number => Number(v.split(".")[0]);
const newer = computed(() => major(props.page.halyard) > major(VERSION));
const chosenLens = computed(() => effectiveLens(props.page, renders));
const lens = computed(() => (props.forceList || newer.value ? "" : chosenLens.value.lens));
const lensView = computed(() => (lens.value ? lensRenderer(lens.value) : null) ?? ListLens);

/* On a tabbed page the lens sees the open tab's children as if they were the whole page (vocabulary 1). */
const page = computed<Page>(() => {
  const n = tabbed.value ? openTabNode.value : null;
  if (!n) return props.page;
  const { blocks, markup } = flatten({ children: n.children });
  return { ...props.page, blocks, markup };
});
const resolver = computed(() => new Resolver(invalid.value ? { ...props.page, blocks: [], markup: [], actions: [] } : props.page));
const fullIndex = computed(() => new PageIndex(invalid.value ? { children: [] } : tree(props.page)));
/* A tabbed page (vocabulary 11.5): every root child is a tab; the lens draws the open tab's children. */
const tabbed = computed(() => isTabbed(fullIndex.value.root));
const openTab = ref("");
const tabNodes = computed(() => (tabbed.value ? fullIndex.value.root.children : []));
const openTabNode = computed(() => {
  const ns = tabNodes.value;
  return ns.find((n) => n.markup!.id === openTab.value) ?? ns.find((n) => decodeTabV1(n.markup!.props).value.open) ?? ns[0] ?? null;
});
const index = computed(() => (tabbed.value && openTabNode.value ? new PageIndex({ children: openTabNode.value.children }) : fullIndex.value));
/* Opening an empty tab runs its navigation action, so the server can fill it. */
const selected = ref("");
const busy = ref<string[]>([]);
const running = ref<string[]>([]);
const chosen = ref<string[]>([]);
const form = ref<FormRequest | null>(null);
const formProblems = ref<Problem[]>([]);
const problems = computed(() => props.problems);
const pending = computed(() => props.pending || busy.value.length > 0);
const manyActions = computed(() => (props.page.actions ?? []).filter(isBulk));
const chosenActions = computed(() => bulkActions(resolver.value, chosen.value));

function remove(list: string[], x: string): string[] {
  const i = list.indexOf(x);
  return i < 0 ? list : list.filter((_, j) => j !== i);
}

async function submit(action: Action, perf: Performance): Promise<unknown> {
  if (!props.submit) return undefined;
  const subject = perf.subject ?? "";
  busy.value = [...busy.value, subject];
  running.value = [...running.value, action.id];
  try {
    return await props.submit(action, perf);
  } finally {
    busy.value = remove(busy.value, subject);
    running.value = remove(running.value, action.id);
  }
}

/** Runs an action that needs no more input. Resolves to the outcome of a submit, or null. */
async function execute(action: Action, perf: Performance): Promise<unknown> {
  if (action.submit) return submit(action, perf);
  const to = resolver.value.fill(action, perf.subject ?? "", perf.target ?? "");
  if (to && action.to) {
    if (isQueryForm(action) && perf.values) {
      const q = resolver.value.query(action, perf.subject ?? "", perf.target ?? "", perf.values);
      if (q.ok) app.open(q.path, "replace");
      return null;
    }
    app.open(to, action.intent === "replace" ? "replace" : "drill");
  }
  return null;
}

function run(action: Action, perf: Performance = {}): void {
  const inputs = formFor(action, perf, ctx);
  if (inputs) {
    formProblems.value = [];
    form.value = { action, perf, inputs };
    return;
  }
  void execute(action, perf);
}

const formBusy = ref(false);

async function confirm(values: Record<string, unknown>): Promise<void> {
  const req = form.value;
  if (!req || formBusy.value) return;
  const perf: Performance = { ...req.perf };
  const rest = { ...values };
  if (TARGET_INPUT in rest) {
    perf.target = String(rest[TARGET_INPUT]);
    delete rest[TARGET_INPUT];
  }
  if (Object.keys(rest).length) perf.values = rest;
  if (!req.action.submit) {
    form.value = null;
    void execute(req.action, perf);
    return;
  }
  formBusy.value = true;
  try {
    const out = (await execute(req.action, perf)) as { outcome?: string; refused?: Problem[] } | undefined;
    if (form.value !== req) return;
    if (out?.outcome === "refused") formProblems.value = out.refused ?? [];
    else if (out) form.value = null;
  } finally {
    formBusy.value = false;
  }
}

function runMany(action: Action): void {
  const ids = chosen.value.slice(0, MAX_SUBJECTS);
  if (!ids.length) return;
  const perf: Performance = { subjects: ids };
  if (action.form?.length) {
    formProblems.value = [];
    form.value = { action, perf, inputs: action.form.map((i) => ({ ...i })) };
    return;
  }
  void submit(action, perf).then((out) => {
    if ((out as { outcome?: string } | undefined)?.outcome === "stored") chosen.value = [];
  });
}

const ctx: ViewContext = {
  page,
  resolver,
  index,
  problems,
  selected,
  pending,
  busy,
  form,
  running,
  chosen,
  manyActions,
  run,
  submit,
  open: (p) => app.open(p, "drill"),
  href: (p) => app.href(p),
};
provide(viewKey, ctx);

/*
 * A form page: no lens, no markup, at most one block without fields, and one
 * main page action with a form. The form is drawn in the page, not as a
 * dialog; a decline page action is its Cancel button.
 */
const pageForm = computed<Action | null>(() => {
  const p = props.page;
  if (invalid.value || p.lens || (p.markup?.length ?? 0) > 0 || p.blocks.length > 1) return null;
  if (p.blocks.some((b) => blockProps(b).fields.length > 0)) return null;
  const mains = resolver.value.pageActions().filter((a) => a.weight === "main" && (a.form?.length ?? 0) > 0);
  return mains.length === 1 ? mains[0]! : null;
});
const pageCancel = computed(() => (pageForm.value ? (resolver.value.pageActions().find((a) => a.weight === "decline" && !a.form?.length) ?? null) : null));
const inlineProblems = ref<Problem[]>([]);
const inlineBusy = ref(false);

async function confirmInline(values: Record<string, unknown>): Promise<void> {
  const a = pageForm.value;
  if (!a || inlineBusy.value) return;
  const perf: Performance = { ...pagePerf.value, values };
  if (!a.submit) {
    void execute(a, perf);
    return;
  }
  inlineBusy.value = true;
  try {
    const out = (await execute(a, perf)) as { outcome?: string; refused?: Problem[] } | undefined;
    inlineProblems.value = out?.outcome === "refused" ? (out.refused ?? []) : [];
  } finally {
    inlineBusy.value = false;
  }
}

/* View text (vocabulary 15): Markdown above and below the lens of a board, timeline, calendar, table or dashboard. The header text sits under the page title, as the SPA's page description. */
const VIEW_TEXT: readonly string[] = [T.board, T.timeline, T.calendar, T.table, T.dashboard];
const viewText = computed(() => {
  if (!VIEW_TEXT.includes(lens.value)) return { header: "", footer: "" };
  const p = (props.page.props ?? {}) as { header?: unknown; footer?: unknown };
  return { header: typeof p.header === "string" ? p.header : "", footer: typeof p.footer === "string" ? p.footer : "" };
});

const pagePerf = computed<Performance>(() => (props.page.subject ? { subject: props.page.subject } : {}));
const claimed = computed(() => claimedActions(lens.value, props.page));
const allPageActions = computed(() => resolver.value.pageActions().filter((a) => !claimed.value.has(a.id)));
const queryForms = computed(() => allPageActions.value.filter(isQueryForm));
/* On a table the sort input is the column headers, and the other filters sit behind "+ Filter" next to search, as in the SPA list. */
const tableLens = computed(() => lens.value === T.table);
const hiddenInputs = computed(() => {
  if (!tableLens.value) return [];
  const s = sortInput(props.page, ["title", ...(columns(props.page) ?? []).map((c) => c.field)]);
  return s ? [`${s.action.id}/${s.input.name}`] : [];
});
/* Pagination (navigation to this page with another query) goes under the lens, as the SPA's pager; the rest is the header toolbar. */
const pager = computed(() => allPageActions.value.filter((a) => !isQueryForm(a) && isSamePageNav(a, props.page)));
const toolbar = computed(() =>
  allPageActions.value.filter((a) => !isQueryForm(a) && !pager.value.includes(a) && a !== pageForm.value && a !== pageCancel.value),
);
const pageWarnings = computed(() => [...(props.page.warnings ?? []), ...props.warnings]);
const titles = (id: string): string => index.value.title(id);

watch(
  () => props.page.path,
  () => {
    selected.value = "";
    form.value = null;
    chosen.value = [];
  },
);

/* Drop chosen ids that left the page, as an edit frame may remove rows. */
watch(fullIndex, (idx) => {
  if (chosen.value.some((id) => !idx.blocks.has(id))) chosen.value = chosen.value.filter((id) => idx.blocks.has(id));
});

const root = ref<HTMLElement | null>(null);

watch(
  () => props.focus,
  async (f) => {
    if (!f || !(fullIndex.value.blocks.has(f.id) || fullIndex.value.markup.has(f.id))) return;
    selected.value = f.id;
    await nextTick();
    const sel = `[data-hy-block="${CSS.escape(f.id)}"],[data-hy-bar="${CSS.escape(f.id)}"]`;
    root.value?.querySelector<HTMLElement>(sel)?.focus();
  },
);

function focusables(): HTMLElement[] {
  const seen = new Set<string>();
  return [...(root.value?.querySelectorAll<HTMLElement>("[data-hy-block]") ?? [])].filter((el) => {
    const id = el.dataset["hyBlock"] ?? "";
    if (seen.has(id) || el.closest(".hy-tl-detail")) return false;
    seen.add(id);
    return true;
  });
}

function keyActions(): [Action, Performance][] {
  const r = resolver.value;
  const id = selected.value;
  const out: [Action, Performance][] = [];
  const block = index.value.blocks.get(id);
  if (block) {
    out.push(...r.blockActions(id).map((a): [Action, Performance] => [a, { subject: id }]));
    for (const f of blockProps(block).fields) {
      if (f.field) out.push(...r.fieldActions(id, f.field).map((a): [Action, Performance] => [a, { subject: id, field: f.field }]));
    }
  }
  const markups = index.value.markup.has(id) ? [id, ...index.value.ancestors(id)] : index.value.ancestors(id);
  for (const m of markups) out.push(...r.markupActions(m).map((a): [Action, Performance] => [a, { subject: m }]));
  out.push(...r.pageActions().map((a): [Action, Performance] => [a, pagePerf.value]));
  return out;
}

function onKey(e: KeyboardEvent): void {
  if (!props.keys || form.value || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || invalid.value) return;
  const t = e.target as HTMLElement | null;
  const inside = !!t && (t === document.body || !!root.value?.contains(t));
  if (!inside || t?.closest("input,textarea,select,[contenteditable],[role=dialog]")) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const items = focusables();
    const at = items.findIndex((el) => el.dataset["hyBlock"] === selected.value);
    const next = items[e.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1)];
    next?.focus();
    e.preventDefault();
    return;
  }
  if (e.key === "Escape" && chosen.value.length) {
    chosen.value = [];
    e.preventDefault();
    return;
  }
  if (e.key === "Enter") {
    if (t?.closest("button,a")) return;
    const nav = index.value.blocks.has(selected.value)
      ? resolver.value.blockActions(selected.value).find(isNavigation)
      : undefined;
    if (nav) {
      e.preventDefault();
      run(nav, { subject: selected.value });
    }
    return;
  }
  const hit = keyActions().find(([a]) => a.key === e.key);
  if (hit) {
    e.preventDefault();
    run(hit[0], hit[1]);
  }
}

onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));

defineExpose({ ctx });
</script>

<template>
  <div
    ref="root"
    :class="['hy-page', { 'hy-page--bare': props.bare }]"
    :data-lens="lens || 'outline'"
    :data-lens-problem="chosenLens.problem || undefined"
    :aria-busy="pending"
  >
    <header v-if="!props.bare" class="hy-page-header">
      <div class="hy-page-title-row hy-toolbar">
        <h1 :class="['hy-page-title', { 'hy-visually-hidden': lens === T.item }]">{{ props.page.title }}</h1>
        <ActionBar v-if="!invalid" class="hy-page-actions" :actions="toolbar" :perf="pagePerf" label="Page actions" />
      </div>
      <MarkdownView v-if="viewText.header.trim()" class="hy-view-text hy-view-text--header" :source="viewText.header" />
      <div v-if="!invalid && queryForms.length" class="hy-header-filters">
        <FilterBar part="search" :actions="queryForms" :perf="pagePerf" />
        <FilterBar v-if="tableLens" part="filters" popover :actions="queryForms" :perf="pagePerf" :hide="hiddenInputs" />
      </div>
    </header>
    <div class="hy-page-body">
      <p v-if="invalid" class="hy-invalid" role="alert">
        This page cannot be shown: <code>{{ invalid.code }}</code> ({{ invalid.id }}).
      </p>
      <template v-else>
        <p v-if="newer" class="hy-notice" role="status">
          This page uses Halyard {{ props.page.halyard }}, which is newer than this client understands. It is shown as an outline.
        </p>
        <FilterBar v-if="queryForms.length && !tableLens" part="filters" :actions="queryForms" :perf="pagePerf" />
        <ProblemList :problems="props.problems" kind="refused" :titles="titles" />
        <ProblemList :problems="pageWarnings" kind="warning" :titles="titles" />
        <div v-if="chosen.length" class="hy-bulk-bar" role="toolbar" aria-label="Selected items">
          <span class="hy-bulk-count">{{ chosen.length }} selected</span>
          <button
            v-for="a in chosenActions"
            :key="a.id"
            type="button"
            :class="['hy-act', `hy-act--${a.weight ?? 'other'}`]"
            :data-action="a.id"
            :disabled="running.includes(a.id)"
            @click="runMany(a)"
          >
            {{ a.label }}
          </button>
          <button type="button" class="hy-act hy-act--ghost" @click="chosen = []">Clear</button>
        </div>
        <FormDialog
          v-if="pageForm"
          :key="`${props.page.path}#${pageForm.id}`"
          inline
          :form-id="`${props.page.path}#${pageForm.id}`"
          :title="props.page.blocks[0]?.label ?? ''"
          :help="pageForm.help"
          :inputs="pageForm.form!"
          :confirm="pageForm.label"
          :weight="pageForm.weight"
          :busy="inlineBusy"
          :problems="inlineProblems"
          :cancel-label="pageCancel?.label ?? ''"
          @confirm="confirmInline"
          @cancel="pageCancel && run(pageCancel, pagePerf)"
        />
        <TabBar v-else-if="tabbed" v-model="openTab" :tabs="tabNodes" v-slot="{ node }">
          <component :is="lensView" v-if="node === openTabNode" />
        </TabBar>
        <component :is="lensView" v-else-if="!pageForm" />
        <MarkdownView v-if="viewText.footer.trim()" class="hy-view-text hy-view-text--footer" :source="viewText.footer" />
        <ActionBar v-if="pager.length" class="hy-pager" :actions="pager" :perf="pagePerf" label="Pages" />
      </template>
    </div>
    <FormDialog
      v-if="form"
      :key="form.action.id + (form.perf.subject ?? '')"
      :form-id="`${props.page.path}#${form.action.id}`"
      :title="form.action.label"
      :help="form.action.help"
      :inputs="form.inputs"
      :confirm="form.action.label"
      :weight="form.action.weight"
      :busy="formBusy"
      :problems="formProblems"
      @confirm="confirm"
      @cancel="form = null"
    />
  </div>
</template>
