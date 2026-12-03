<script setup lang="ts">
import {
  propFields,
  Resolver,
  tree,
  validate,
  type Action,
  type Page,
  type Performance,
  type Problem,
} from "@sourcehaven/halyard";
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
import { formFor, isNavigation, PageIndex, TARGET_INPUT, viewKey, type FormRequest, type ViewContext } from "../context";
import { effectiveLens, type Lens } from "../vocab";
import ActionBar from "./ActionBar.vue";
import BoardLens from "./BoardLens.vue";
import FormDialog from "./FormDialog.vue";
import ItemLens from "./ItemLens.vue";
import ListLens from "./ListLens.vue";
import ProblemList from "./ProblemList.vue";
import TableLens from "./TableLens.vue";
import TimelineLens from "./TimelineLens.vue";

/**
 * Draws one page with the lens its shape allows, falling back to `list`.
 * Navigation goes to `navigate`; submits go to `submit`, which should return
 * when the outcome is in (a {@link PageSession} does). A new `focus` object
 * selects its id, as an outcome's `focus` asks (core 7.3).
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
  }>(),
  { problems: () => [], warnings: () => [], pending: false, focus: null, submit: undefined, navigate: undefined, forceList: false },
);

const invalid = computed(() => validate(props.page));
const newer = computed(() => Number(props.page.halyard.split(".")[0]) > 1);
const chosen = computed(() => effectiveLens(props.page));
const lens = computed<Lens>(() => (props.forceList || newer.value ? "list" : chosen.value.lens));

const page = computed(() => props.page);
const resolver = computed(() => new Resolver(invalid.value ? { ...props.page, blocks: [], markup: [], actions: [] } : props.page));
const index = computed(() => new PageIndex(invalid.value ? { children: [] } : tree(props.page)));
const selected = ref("");
const busy = ref<string[]>([]);
const form = ref<FormRequest | null>(null);
const problems = computed(() => props.problems);
const pending = computed(() => props.pending || busy.value.length > 0);

async function submit(action: Action, perf: Performance): Promise<unknown> {
  if (!props.submit) return undefined;
  const subject = perf.subject ?? "";
  busy.value = [...busy.value, subject];
  try {
    return await props.submit(action, perf);
  } finally {
    const i = busy.value.indexOf(subject);
    busy.value = busy.value.filter((_, j) => j !== i);
  }
}

function execute(action: Action, perf: Performance): void {
  if (action.submit) {
    void submit(action, perf);
    return;
  }
  const to = resolver.value.fill(action, perf.subject ?? "", perf.target ?? "");
  if (to && action.to) props.navigate?.(to);
}

function run(action: Action, perf: Performance = {}): void {
  const inputs = formFor(action, perf, ctx);
  if (inputs) {
    form.value = { action, perf, inputs };
    return;
  }
  execute(action, perf);
}

function confirm(values: Record<string, unknown>): void {
  const req = form.value;
  form.value = null;
  if (!req) return;
  const perf: Performance = { ...req.perf };
  const rest = { ...values };
  if (TARGET_INPUT in rest) {
    perf.target = String(rest[TARGET_INPUT]);
    delete rest[TARGET_INPUT];
  }
  if (Object.keys(rest).length) perf.values = rest;
  execute(req.action, perf);
}

const ctx: ViewContext = { page, resolver, index, problems, selected, pending, busy, form, run, submit };
provide(viewKey, ctx);

const pagePerf = computed<Performance>(() => (props.page.subject ? { subject: props.page.subject } : {}));
const pageActions = computed(() => resolver.value.pageActions());
const pageWarnings = computed(() => [...(props.page.warnings ?? []), ...props.warnings]);
const pageProblems = computed(() => props.problems);
const titles = (id: string): string => index.value.title(id);

watch(
  () => props.page.path,
  () => {
    selected.value = "";
    form.value = null;
  },
);

const root = ref<HTMLElement | null>(null);

watch(
  () => props.focus,
  async (f) => {
    if (!f || !(index.value.blocks.has(f.id) || index.value.markup.has(f.id))) return;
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
    for (const f of propFields(block.props)) {
      if (f.field) out.push(...r.fieldActions(id, f.field).map((a): [Action, Performance] => [a, { subject: id, field: f.field }]));
    }
  }
  const markups = index.value.markup.has(id) ? [id, ...index.value.ancestors(id)] : index.value.ancestors(id);
  for (const m of markups) out.push(...r.markupActions(m).map((a): [Action, Performance] => [a, { subject: m }]));
  out.push(...r.pageActions().map((a): [Action, Performance] => [a, pagePerf.value]));
  return out;
}

function onKey(e: KeyboardEvent): void {
  if (form.value || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || invalid.value) return;
  const t = e.target as HTMLElement | null;
  const inside = !!t && (t === document.body || !!root.value?.contains(t));
  if (!inside || t?.closest("input,textarea,select,[contenteditable]")) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const items = focusables();
    const at = items.findIndex((el) => el.dataset["hyBlock"] === selected.value);
    const next = items[e.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1)];
    next?.focus();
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
</script>

<template>
  <div ref="root" class="hy-page" :data-lens="lens" :data-lens-problem="chosen.problem || undefined" :aria-busy="pending">
    <div class="hy-toolbar">
      <h1 class="hy-page-title">{{ props.page.title }}</h1>
      <ActionBar v-if="!invalid" :actions="pageActions" :perf="pagePerf" label="Page actions" />
    </div>
    <p v-if="invalid" class="hy-invalid" role="alert">
      This page cannot be shown: <code>{{ invalid.code }}</code> ({{ invalid.id }}).
    </p>
    <template v-else>
      <p v-if="newer" class="hy-notice" role="status">
        This page uses Halyard {{ props.page.halyard }}, which is newer than this client understands. It is shown as an outline.
      </p>
      <ProblemList :problems="pageProblems" kind="refused" :titles="titles" />
      <ProblemList :problems="pageWarnings" kind="warning" :titles="titles" />
      <BoardLens v-if="lens === 'board'" />
      <TimelineLens v-else-if="lens === 'timeline'" />
      <ItemLens v-else-if="lens === 'item'" />
      <TableLens v-else-if="lens === 'table'" />
      <ListLens v-else />
    </template>
    <FormDialog
      v-if="form"
      :key="form.action.id + (form.perf.subject ?? '')"
      :title="form.action.label"
      :help="form.action.help"
      :inputs="form.inputs"
      :confirm="form.action.label"
      :weight="form.action.weight"
      @confirm="confirm"
      @cancel="form = null"
    />
  </div>
</template>
