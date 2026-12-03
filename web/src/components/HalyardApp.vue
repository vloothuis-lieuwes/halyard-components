<script setup lang="ts">
import {
  PageSession,
  ProblemError,
  type Action,
  type NavItem,
  type Page,
  type Performance,
  type Problem,
  type Shell,
} from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import type { AppClient, StreamState } from "../context";
import PageView from "./PageView.vue";
import ProblemList from "./ProblemList.vue";

/**
 * A complete Halyard client: shell navigation and the current page, kept
 * live from the server's stream. With `hash` set, the page path lives in
 * `location.hash`, so links and the back button work.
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
const inFlight = ref(0);
const stream = ref<StreamState>("none");
const current = ref("");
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

const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

const asProblem = (e: unknown): Problem =>
  e instanceof ProblemError ? e.problem : { code: "unavailable", detail: e instanceof Error ? e.message : String(e) };

async function live(s: PageSession, signal: AbortSignal): Promise<void> {
  if (!props.client.stream) return;
  let wait = props.retryMs;
  stream.value = "connecting";
  while (!signal.aborted) {
    try {
      const watching = s.watch(signal);
      stream.value = "live";
      await watching;
      wait = props.retryMs;
    } catch {
      wait = Math.min(wait * 2, props.retryMs * 16);
    }
    if (signal.aborted) return;
    stream.value = "reconnecting";
    await sleep(wait, signal);
    if (signal.aborted) return;
    try {
      await s.load(signal);
    } catch {
      wait = Math.min(wait * 2, props.retryMs * 16);
    }
  }
}

async function open(path: string): Promise<void> {
  abort?.abort();
  const ctl = new AbortController();
  abort = ctl;
  current.value = path;
  const s = new PageSession(props.client, path);
  session = s;
  problems.value = [];
  warnings.value = [];
  loadError.value = [];
  s.subscribe((x) => {
    if (session !== x) return;
    page.value = x.page;
    problems.value = x.problems;
    warnings.value = x.warnings;
  });
  try {
    await s.load(ctl.signal);
  } catch (e) {
    if (ctl.signal.aborted) return;
    page.value = null;
    loadError.value = [asProblem(e)];
    return;
  }
  void live(s, ctl.signal);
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
  if (!s) return undefined;
  inFlight.value++;
  try {
    const out = await s.submit(action, perf);
    if (out.outcome === "stored" && out.to && session === s) navigate(out.to);
    return out;
  } catch (e) {
    if (session === s) problems.value = [asProblem(e)];
    return undefined;
  } finally {
    inFlight.value--;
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
      <span class="hy-stream" :data-state="stream" :title="`Stream: ${stream}`">{{ stream === "none" ? "" : stream }}</span>
    </nav>
    <main class="hy-main">
      <ProblemList :problems="loadError" kind="refused" />
      <PageView
        v-if="page"
        :page="page"
        :problems="problems"
        :warnings="warnings"
        :pending="inFlight > 0"
        :submit="submit"
        :navigate="navigate"
      />
    </main>
  </div>
</template>
