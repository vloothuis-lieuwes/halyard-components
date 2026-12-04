<script setup lang="ts">
import {
  PageSession,
  SubmitQueue,
  ProblemError,
  type Action,
  type NavItem,
  type Page,
  type Performance,
  type Problem,
  type Shell,
  type StreamState,
} from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import type { AppClient } from "../context";
import { CATALOG, OPTIMISTIC_KINDS } from "../vocab";
import PageView from "./PageView.vue";
import ProblemList from "./ProblemList.vue";

/**
 * A complete Halyard client: shell navigation and the current page, kept
 * live from the server's stream by a `PageSession`. With `hash` set, the
 * page path lives in `location.hash`, so links and the back button work.
 * `retryMs` is the first reconnect delay; it doubles up to 16 times that.
 * Build the client with `caps: caps()` so the server sends the types the
 * registry draws.
 */
const props = withDefaults(defineProps<{ client: AppClient; path?: string; hash?: boolean; retryMs?: number }>(), {
  path: "",
  hash: true,
  retryMs: 1000,
});

const shell = shallowRef<Shell | null>(null);
const page = shallowRef<Page | null>(null);
const problems = shallowRef<Problem[]>([]);
const warnings = shallowRef<Problem[]>([]);
const loadError = shallowRef<Problem[]>([]);
const gone = shallowRef<Problem | null>(null);
const focus = shallowRef<{ id: string } | null>(null);
const pendingCount = ref(0);
const stream = ref<StreamState>("idle");
const current = ref("");
/* One submit queue per client: every page submits in order through it (core 7.3). */
const queue = new SubmitQueue(props.client);
let session: PageSession | null = null;
let abort: AbortController | null = null;

const groups = computed(() => {
  const out: { group: string; items: NavItem[] }[] = [];
  for (const n of shell.value?.nav ?? []) {
    const g = n.group ?? "";
    const last = out[out.length - 1];
    if (last && last.group === g) last.items.push(n);
    else out.push({ group: g, items: [n] });
  }
  return out;
});

const asProblem = (e: unknown): Problem =>
  e instanceof ProblemError ? e.problem : { code: "unavailable", detail: e instanceof Error ? e.message : String(e) };

async function open(path: string): Promise<void> {
  abort?.abort();
  const ctl = new AbortController();
  abort = ctl;
  current.value = path;
  const s = new PageSession(queue, path, {
    kinds: OPTIMISTIC_KINDS,
    types: CATALOG.propTypes,
    backoff: (n) => props.retryMs * 2 ** Math.min(n, 4),
  });
  session = s;
  problems.value = [];
  warnings.value = [];
  loadError.value = [];
  gone.value = null;
  focus.value = null;
  stream.value = "idle";
  s.subscribe((x) => {
    if (session !== x) return;
    page.value = x.page;
    problems.value = x.problems;
    warnings.value = x.warnings;
    gone.value = x.gone;
    pendingCount.value = x.pending.length;
    stream.value = x.stream;
    const f = x.takeFocus();
    if (f) focus.value = { id: f };
  });
  try {
    await s.load(ctl.signal);
  } catch (e) {
    if (ctl.signal.aborted) return;
    page.value = null;
    loadError.value = [asProblem(e)];
    return;
  }
  if (props.client.stream) void s.watch(ctl.signal);
}

function navigate(path: string): void {
  if (props.hash && typeof location !== "undefined") {
    if (location.hash.slice(1) === path) void open(path);
    else location.hash = path;
    return;
  }
  void open(path);
}

async function submit(action: Action, perf: Performance): Promise<unknown> {
  const s = session;
  if (!s || s.gone) return undefined;
  try {
    const out = await s.submit(action, perf);
    if (out.outcome === "stored" && out.to && session === s) navigate(out.to);
    return out;
  } catch (e) {
    if (session === s) problems.value = [asProblem(e)];
    return undefined;
  }
}

const onHash = (): void => {
  const p = decodeURI(location.hash.slice(1));
  if (p && p !== current.value) void open(p);
};

onMounted(async () => {
  if (props.hash) window.addEventListener("hashchange", onHash);
  try {
    shell.value = await props.client.shell();
  } catch (e) {
    loadError.value = [asProblem(e)];
  }
  const fromHash = props.hash ? decodeURI(location.hash.slice(1)) : "";
  const start = fromHash || props.path || shell.value?.home || shell.value?.nav[0]?.path || "";
  if (start) await open(start);
});

onBeforeUnmount(() => {
  abort?.abort();
  queue.close();
  if (props.hash) window.removeEventListener("hashchange", onHash);
});

defineExpose({ navigate, open });
</script>

<template>
  <div class="hy-app">
    <nav class="hy-shell" :aria-label="shell?.title ?? 'Navigation'">
      <span class="hy-shell-title">{{ shell?.title }}</span>
      <div v-for="g in groups" :key="g.group" class="hy-nav-group">
        <span v-if="g.group" class="hy-nav-heading">{{ g.group }}</span>
        <a
          v-for="n in g.items"
          :key="n.path"
          :href="props.hash ? `#${n.path}` : undefined"
          :class="['hy-nav-link', { 'hy-nav-current': n.path === current }]"
          :aria-current="n.path === current ? 'page' : undefined"
          @click="!props.hash && ($event.preventDefault(), navigate(n.path))"
        >
          {{ n.label }}
        </a>
      </div>
      <span class="hy-stream" :data-state="stream" :title="`Stream: ${stream}`">{{ stream === "idle" ? "" : stream }}</span>
    </nav>
    <main class="hy-main">
      <ProblemList :problems="loadError" kind="refused" />
      <div v-if="gone" class="hy-gone" role="alert">
        <p class="hy-notice">This page is no longer available.</p>
        <ProblemList :problems="[gone]" kind="refused" />
      </div>
      <PageView
        v-else-if="page"
        :page="page"
        :problems="problems"
        :warnings="warnings"
        :pending="pendingCount > 0"
        :focus="focus"
        :submit="submit"
        :navigate="navigate"
      />
    </main>
  </div>
</template>
