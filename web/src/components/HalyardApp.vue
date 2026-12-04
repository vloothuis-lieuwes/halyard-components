<script setup lang="ts">
import {
  canonical,
  isQueryForm,
  navigate as navStack,
  nameOf,
  outcomeNav,
  Resolver,
  SideTracker,
  SubmitQueue,
  sideNavigate,
  validPath,
  type Action,
  type NavItem,
  type Outcome,
  type Page,
  type Performance,
  type Screen,
  type Shell,
} from "@sourcehaven/halyard";
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from "vue";
import { appKey, confirmExternal, sameOriginPath, pathOnly, plainClick, type AppServices, type FileTransport, type OpenMode, type PaletteItem } from "../app";
import { sideFooterKey, type AppClient } from "../context";
import { PENDING, useDelayed } from "../delay";
import { glyph } from "../format";
import { asProblem, LivePage } from "../live";
import { entryAction } from "../menu";
import { useTheme, type Theme } from "../theme";
import { CATALOG, decodeMenuitemV1, OPTIMISTIC_KINDS, T } from "../vocab";
import CommandPalette from "./CommandPalette.vue";
import HyIcon from "./HyIcon.vue";
import PageView from "./PageView.vue";
import ProblemList from "./ProblemList.vue";
import ShortcutsDialog from "./ShortcutsDialog.vue";

/**
 * A complete Halyard client laid out as rela's SPA: the side page as the
 * left sidebar (core 10.2), the top screen of the stack (core 10.1) with
 * its header, filter bar and lens, a progress bar for slow loads, a
 * light, dark or system theme, a command palette (cmd-K or ctrl-K) and a
 * shortcuts list (?). Both pages stay live; a hidden browser tab closes
 * its streams and fetches both pages again when shown (design 7).
 *
 * With `routing: "path"` (the default) the top screen's path is the URL
 * path, as in the SPA (`/kanban/ticket_board`), kept with the history API;
 * the server must answer the shell for such paths. `"hash"` keeps it in
 * `location.hash`; `"none"` leaves the URL alone. Either way links
 * are real links and the back button works. `files` handles `file` inputs
 * and `download@1` links; `asset` resolves Markdown images. Build the
 * client with `clientCaps()` so the server sends what this client draws.
 */
const props = withDefaults(
  defineProps<{
    client: AppClient;
    path?: string;
    routing?: "path" | "hash" | "none";
    retryMs?: number;
    files?: FileTransport | null;
    asset?: ((path: string) => string | undefined) | null;
  }>(),
  { path: "", routing: "path", retryMs: 1000, files: null, asset: null },
);

const opts = {
  kinds: OPTIMISTIC_KINDS,
  types: CATALOG.propTypes,
  backoff: (n: number) => props.retryMs * 2 ** Math.min(n, 4) + (n > 0 ? Math.random() * 2000 * Math.min(1, props.retryMs / 1000) : 0),
};

const shell = shallowRef<Shell | null>(null);
const shellError = shallowRef<ReturnType<typeof asProblem> | null>(null);
const stack = ref<Screen[]>([]);
const main = shallowRef<LivePage | null>(null);
const side = shallowRef<LivePage | null>(null);
/* One submit queue per window: the screen and the side page submit in order through it (core 7.3). */
const queue = new SubmitQueue(props.client);
const tracker = new SideTracker(queue, opts);
const loadingMain = ref(false);
const progress = useDelayed(() => loadingMain.value || (main.value?.state.value.pending ?? 0) > 0, PENDING.navDelayMs, PENDING.navMinMs);
const dirty = ref(new Set<string>());
const theme = useTheme();
const palette = ref(false);
const shortcuts = ref(false);
const collapsed = ref(false);

const top = computed(() => stack.value[stack.value.length - 1] ?? null);
const current = computed(() => top.value?.path ?? "");
const home = computed(() => shell.value?.home || shell.value?.nav[0]?.path || "");
const mainState = computed(() => main.value?.state.value ?? null);
const sideState = computed(() => side.value?.state.value ?? null);
const mainPage = computed(() => mainState.value?.page ?? null);
const loadedSide = computed(() => (sideState.value?.gone ? null : (sideState.value?.page ?? null)));
/*
 * While a new side page loads, the last one stays; the shell's flat nav is
 * drawn only when no side page applies (core 10.2), never as a stand-in
 * while one loads. Before the first side page arrives, a shell that names
 * one gets an empty sidebar.
 */
const lastSide = shallowRef<Page | null>(null);
const sideExpected = ref(false);
watch(loadedSide, (p) => {
  if (p) lastSide.value = p;
});
const sidePage = computed(() => loadedSide.value ?? (side.value ? lastSide.value : null));
const sideLoading = computed(() => !sidePage.value && (!!side.value || (sideExpected.value && !main.value?.state.value.page)));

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

function href(path: string): string | undefined {
  if (!validPath(path)) return undefined;
  if (props.routing === "path") return typeof location === "undefined" ? undefined : (sameOriginPath(path, location.origin) ?? undefined);
  return props.routing === "hash" ? `#${path}` : undefined;
}

function setHash(path: string, push: boolean): void {
  if (props.routing === "none" || typeof location === "undefined") return;
  if (urlPath() === path) return;
  const url = props.routing === "hash" ? `#${path}` : sameOriginPath(path, location.origin);
  if (url === null) return;
  if (push) history.pushState(null, "", url);
  else history.replaceState(history.state, "", url);
}

function askDiscard(): boolean {
  return dirty.value.size === 0 || window.confirm("You have unsaved changes. Discard them?");
}

/** Shows the top screen: opens its page unless it is already open. */
async function show(): Promise<void> {
  const path = current.value;
  if (!path || main.value?.path === path) return;
  main.value?.close();
  const live = LivePage.open(queue, path, opts);
  main.value = live;
  loadingMain.value = true;
  const ok = await live.load();
  if (main.value !== live) return;
  loadingMain.value = false;
  if (ok) {
    followSide(live.state.value.page);
    if (visible()) live.watch();
  } else followSide(null);
}

function followSide(page: Page | null): void {
  const before = tracker.session;
  /* A failed load keeps the side page, or shows the shell's default side page when there is none yet. */
  const s = tracker.follow(page ?? (side.value ? null : ({} as Page)), shell.value);
  if (s === before && side.value) return;
  side.value?.close();
  side.value = s ? new LivePage(props.client, s) : null;
  if (!s && page) {
    lastSide.value = null;
    sideExpected.value = false;
  }
  if (side.value) {
    const live = side.value;
    void live.load().then((ok) => ok && visible() && live.watch());
  }
}

function setStack(next: Screen[], push: boolean): void {
  stack.value = next;
  const p = current.value;
  if (p) setHash(p, push);
  void show();
}

/** Opens a path: drill pushes a screen, replace swaps the top, reset starts a new stack (side links, switcher). */
function open(path: string, mode: OpenMode = "drill"): void {
  if (!validPath(path)) return;
  if (mode === "reset") {
    if (path === current.value && stack.value.length === 1) return;
    if (!askDiscard()) return;
    dirty.value = new Set();
    setStack([{ path }], true);
    return;
  }
  const next = navStack(stack.value, { to: path, intent: mode === "replace" ? "replace" : "drill" }, home.value);
  setStack(next, mode !== "replace");
}

function applyNav(out: Outcome, fromSide: boolean): void {
  if (out.outcome !== "stored") return;
  const n = outcomeNav(out);
  if (fromSide) {
    if (!n.to || !validPath(n.to)) return;
    if (!askDiscard()) return;
    setStack(sideNavigate(stack.value, n), true);
    return;
  }
  if (!n.to && !n.dismiss) return;
  const before = current.value;
  const next = navStack(stack.value, n, home.value);
  setStack(next, n.intent !== "replace" && !n.dismiss && next.length >= stack.value.length);
  if (current.value === before && main.value) void main.value.resume();
}

function dismissTop(): void {
  applyNav({ outcome: "stored", dismiss: true }, false);
}

async function submitMain(action: Action, perf: Performance): Promise<unknown> {
  const live = main.value;
  if (!live || live.session.gone) return undefined;
  try {
    const p: Performance = stack.value.length > 1 ? { ...perf, stack: stack.value } : perf;
    const out = await live.session.submit(action, p);
    if (main.value === live) applyNav(out, false);
    return out;
  } catch (e) {
    if (main.value === live) live.state.value = { ...live.state.value, problems: [asProblem(e)] };
    return undefined;
  }
}

async function submitSide(action: Action, perf: Performance): Promise<unknown> {
  const live = side.value;
  if (!live || live.session.gone) return undefined;
  try {
    const out = await live.session.submit(action, perf);
    applyNav(out, true);
    return out;
  } catch (e) {
    live.state.value = { ...live.state.value, problems: [asProblem(e)] };
    return undefined;
  }
}

const services: AppServices = {
  href,
  open,
  current,
  files: props.files,
  fetchPage: (p, signal) => props.client.page(p, signal),
  dirty,
  confirmExternal,
  asset: (p) => (validPath(p) && props.asset ? props.asset(p) : undefined),
};
provide(appKey, services);
/* The side page's footer section is drawn in the fixed sidebar footer, not in the scrolling part. */
const sideFooterId = `hy-side-footer-${Math.random().toString(36).slice(2)}`;
provide(sideFooterKey, `#${sideFooterId}`);

/* The side page navigates by resetting the stack (core 10.2). */
const sideServices: AppServices = { ...services, open: (p) => open(p, "reset") };

/** The page path the URL names: the path and query, or the fragment in hash routing. */
function urlPath(): string {
  if (props.routing === "none" || typeof location === "undefined") return "";
  if (props.routing === "hash") {
    try {
      return decodeURI(location.hash.slice(1));
    } catch {
      return "";
    }
  }
  const p = location.pathname + location.search;
  return p === "/" ? "" : p;
}

function onUrl(): void {
  const p = urlPath();
  if (!p || p === current.value || !validPath(p)) return;
  const at = stack.value.findIndex((s) => s.path === p);
  stack.value = at >= 0 ? stack.value.slice(0, at + 1) : [...stack.value, { path: p }];
  void show();
}

function visible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

function onVisibility(): void {
  if (visible()) {
    void main.value?.resume();
    void side.value?.resume();
  } else {
    main.value?.pause();
    side.value?.pause();
  }
}

function onUnload(e: BeforeUnloadEvent): void {
  if (dirty.value.size) e.preventDefault();
}

/* Palette and shortcuts over the side page, the shell navigation and the current page. */
function sideEntries(): { label: string; path: string; icon: string; key?: string }[] {
  const p = sidePage.value;
  if (!p) return [];
  let r: Resolver;
  try {
    r = new Resolver(p);
  } catch {
    return [];
  }
  return p.blocks
    .filter((b) => canonical(b.type) === T.menuitem)
    .flatMap((b) => {
      const a = entryAction(r, b.id);
      const to = a ? r.fill(a, b.id) : null;
      return to && validPath(to) ? [{ label: nameOf(b), path: to, icon: glyph(decodeMenuitemV1(b.props).value.icon), key: a?.key }] : [];
    });
}

const searchPath = computed(() => sideEntries().find((e) => e.icon === "search")?.path ?? "");

async function search(q: string): Promise<void> {
  const path = searchPath.value;
  if (!path) return;
  try {
    const page = await props.client.page(path);
    const r = new Resolver(page);
    const form = r.pageActions().find((a) => isQueryForm(a) && a.form!.some((i) => i.type === "text"));
    const input = form?.form!.find((i) => i.type === "text");
    const res = form && input ? r.query(form, page.subject ?? "", "", { [input.name]: q }) : null;
    open(res?.ok ? res.path : path, "reset");
  } catch {
    open(path, "reset");
  }
}

const paletteItems = computed<PaletteItem[]>(() => {
  const out: PaletteItem[] = [];
  for (const e of sideEntries()) out.push({ id: `side:${e.path}`, label: e.label, group: "Go to", icon: e.icon || "chevron-right", hint: e.key, run: () => open(e.path, "reset") });
  for (const n of shell.value?.nav ?? []) out.push({ id: `nav:${n.path}`, label: n.label, group: n.group || "Go to", icon: "chevron-right", run: () => open(n.path, "reset") });
  const page = mainPage.value;
  if (page) {
    try {
      const r = new Resolver(page);
      for (const a of r.pageActions())
        if (!isQueryForm(a)) out.push({ id: `act:${a.id}`, label: a.label, group: page.title, icon: "zap", hint: a.key, run: () => runMainAction(a) });
    } catch {
      /* an invalid page has no actions */
    }
  }
  const seen = new Set<string>();
  return out.filter((i) => !seen.has(i.id) && seen.add(i.id));
});

const pageView = ref<InstanceType<typeof PageView> | null>(null);
function runMainAction(a: Action): void {
  const ctx = pageView.value?.ctx;
  const p = mainPage.value;
  ctx?.run(a, p?.subject ? { subject: p.subject } : {});
}

const shortcutList = computed(() => {
  const out = [
    { key: "⌘K", label: "Command palette", group: "App" },
    { key: "?", label: "Keyboard shortcuts", group: "App" },
    { key: "↑ ↓", label: "Move between items", group: "App" },
    { key: "Enter", label: "Open the selected item", group: "App" },
  ];
  for (const e of sideEntries()) if (e.key) out.push({ key: e.key, label: e.label, group: "Sidebar" });
  const page = mainPage.value;
  for (const a of page?.actions ?? []) if (a.key) out.push({ key: a.key, label: a.label, group: page!.title });
  return out;
});

function inField(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && !!t.closest("input,textarea,select,[contenteditable]");
}

function onKey(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    palette.value = !palette.value;
    return;
  }
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || inField(e.target) || palette.value || shortcuts.value) return;
  if (document.querySelector(".hy-dialog")) return;
  if (e.key === "?") {
    e.preventDefault();
    shortcuts.value = true;
    return;
  }
  const hit = sideEntries().find((x) => x.key === e.key);
  if (hit) {
    e.preventDefault();
    open(hit.path, "reset");
  }
}

function navClick(e: MouseEvent, path: string): void {
  if (!plainClick(e)) return;
  e.preventDefault();
  open(path, "reset");
}

const THEMES: { value: Theme; label: string; icon: string }[] = [
  { value: "system", label: "System", icon: "monitor" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
];

onMounted(async () => {
  if (props.routing === "hash") window.addEventListener("hashchange", onUrl);
  if (props.routing === "path") window.addEventListener("popstate", onUrl);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("keydown", onKey);
  window.addEventListener("beforeunload", onUnload);
  try {
    shell.value = await props.client.shell();
    sideExpected.value = !!shell.value.side;
  } catch (e) {
    shellError.value = asProblem(e);
  }
  const fromHash = urlPath();
  const start = [fromHash, props.path, home.value].find((p) => p && validPath(p)) ?? "";
  if (!start) return;
  stack.value = [{ path: start }];
  if (start !== fromHash) setHash(start, false);
  await show();
});

onBeforeUnmount(() => {
  main.value?.close();
  side.value?.close();
  tracker.close();
  queue.close();
  window.removeEventListener("hashchange", onUrl);
  window.removeEventListener("popstate", onUrl);
  document.removeEventListener("visibilitychange", onVisibility);
  document.removeEventListener("keydown", onKey);
  window.removeEventListener("beforeunload", onUnload);
});

defineExpose({ navigate: (p: string) => open(p, "drill"), open, stack, dirty });
</script>

<template>
  <div :class="['hy-app', { 'hy-app--collapsed': collapsed }]">
    <div v-if="progress" class="hy-progress" role="progressbar" aria-label="Loading" />
    <aside class="hy-sidebar" :aria-label="sidePage?.title ?? shell?.title ?? 'Navigation'">
      <div class="hy-sidebar-scroll">
        <PageView
          v-if="sidePage"
          :key="sidePage.path"
          class="hy-side-page"
          :page="sidePage"
          :problems="sideState?.problems ?? []"
          :warnings="sideState?.warnings ?? []"
          :pending="(sideState?.pending ?? 0) > 0"
          :submit="submitSide"
          :services="sideServices"
          bare
          :keys="false"
        />
        <div v-else-if="sideLoading" class="hy-side-skeleton" aria-busy="true" aria-label="Loading navigation" />
        <nav v-else class="hy-shell-nav" :aria-label="shell?.title ?? 'Navigation'">
          <div class="hy-menu-head"><span class="hy-menu-title">{{ shell?.title }}</span></div>
          <section v-for="g in groups" :key="g.group" class="hy-menu-group">
            <h2 v-if="g.group" class="hy-menu-group-head">{{ g.group }}</h2>
            <a
              v-for="n in g.items"
              :key="n.path"
              :href="href(n.path)"
              :class="['hy-nav-item', { 'hy-nav-item--active': pathOnly(n.path) === pathOnly(current) }]"
              :aria-current="pathOnly(n.path) === pathOnly(current) ? 'page' : undefined"
              @click="navClick($event, n.path)"
            >
              <span class="hy-nav-label">{{ n.label }}</span>
            </a>
          </section>
        </nav>
      </div>
      <footer class="hy-sidebar-foot">
        <div :id="sideFooterId" class="hy-side-footer-slot" />
        <button type="button" class="hy-nav-item" @click="shortcuts = true">
          <kbd class="hy-kbd hy-nav-icon">?</kbd><span class="hy-nav-label">Shortcuts</span>
        </button>
        <div class="hy-segmented hy-theme" role="group" aria-label="Theme">
          <button v-for="t in THEMES" :key="t.value" type="button" :aria-pressed="theme === t.value" @click="theme = t.value">
            <HyIcon :name="t.icon" :size="14" />{{ t.label }}
          </button>
        </div>
        <span class="hy-stream" :data-state="mainState?.stream ?? 'idle'" :title="`Live updates: ${mainState?.stream ?? 'idle'}`">
          {{ mainState?.stream === "live" ? "Live" : mainState?.stream === "reconnecting" ? "Reconnecting" : "" }}
        </span>
      </footer>
    </aside>
    <button type="button" class="hy-collapse" :aria-label="collapsed ? 'Show sidebar' : 'Hide sidebar'" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
      <HyIcon name="panel-left" />
    </button>
    <main class="hy-main">
      <div v-if="top?.intent === 'task' || stack.length > 1" class="hy-stack-bar">
        <button type="button" class="hy-act hy-act--ghost" @click="dismissTop">
          <HyIcon :name="top?.intent === 'task' ? 'x' : 'arrow-left'" :size="14" />{{ top?.intent === "task" ? "Close" : "Back" }}
        </button>
      </div>
      <ProblemList v-if="shellError" :problems="[shellError]" kind="refused" />
      <ProblemList v-if="mainState?.error && !mainPage" :problems="[mainState.error]" kind="refused" />
      <div v-if="mainState?.gone" class="hy-gone" role="alert">
        <p class="hy-notice">This page is no longer available.</p>
        <ProblemList :problems="[mainState.gone]" kind="refused" />
      </div>
      <PageView
        v-else-if="mainPage"
        ref="pageView"
        :page="mainPage"
        :problems="mainState?.problems ?? []"
        :warnings="mainState?.warnings ?? []"
        :pending="(mainState?.pending ?? 0) > 0"
        :focus="mainState?.focus ?? null"
        :submit="submitMain"
      />
    </main>
    <CommandPalette v-if="palette" :items="paletteItems" :search="searchPath ? search : null" @close="palette = false" />
    <ShortcutsDialog v-if="shortcuts" :keys="shortcutList" @close="shortcuts = false" />
  </div>
</template>
