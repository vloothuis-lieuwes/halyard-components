/*
 * The vocabulary fixtures in the full app, without a server: an in-memory
 * fetch serves each passing fixture page at its path. The shell's menu page
 * lists every fixture; pages under /s/eng/ use the sidebar fixture as their
 * menu (core 10.6). Submits are refused. For
 * looking at the renderers: `npm run demo` and open /fixtures.html.
 */
import type { Page, Shell } from "@sourcehaven/halyard";
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { html } from "lit";
import { registerComponents } from "../src/index";
import "../src/style.css";
import "../src/theme";
import { pickTheme } from "./pick-theme";

pickTheme({ fromURL: true });

const files = import.meta.glob<{ page: Page; check: string; name: string }>("../../fixtures/*.json", { eager: true, import: "default" });
// Field looks by value (vocabulary 2): statuses and priorities by slot in their set, done by tone, bug by slot 8.
const LOOKS: Record<string, { color?: { slot: number; of: number }; tone?: string }> = {
  low: { color: { slot: 1, of: 2 } },
  high: { color: { slot: 2, of: 2 } },
  ready: { color: { slot: 1, of: 3 } },
  doing: { color: { slot: 2, of: 3 } },
  review: { color: { slot: 3, of: 3 } },
  done: { tone: "success" },
  bug: { color: { slot: 8, of: 8 } },
};
const pages = new Map<string, Page>();
const entries: { label: string; path: string }[] = [];
for (const f of Object.values(files)) {
  if (f.check !== "ok") continue;
  const p = structuredClone(f.page);
  // Show field looks: where a fixture sends none, the demo adds them by value.
  for (const b of p.blocks) {
    if (b.decor?.some((d) => d.name === "halyard-components.looks@1")) continue;
    const props = b.props as { fields?: { field: string; value: string }[] } | undefined;
    const looks = (props?.fields ?? []).flatMap(({ field, value }) => {
      const look = LOOKS[value.toLowerCase()];
      return look ? [{ key: field, ...look }] : [];
    });
    if (looks.length) b.decor = [...(b.decor ?? []), { name: "halyard-components.looks@1", props: { looks } }];
  }
  if (p.path.startsWith("/s/eng/") && !p.path.endsWith("_side") && p.menu === undefined) p.menu = "/s/eng/_side";
  pages.set(p.path, p);
  pages.set(p.path.split("?")[0]!, p);
  entries.push({ label: f.name.split(":")[0]!, path: p.path });
}

/** The menu page: one section with an entry and an open action per fixture. */
const menu: Page = {
  halyard: "2.1",
  path: "/_menu",
  title: "Fixtures",
  position: "m1",
  blocks: entries.map((e, i) => ({ id: `e${i}`, type: "halyard.entry@1", label: e.label })),
  markup: entries.length ? [{ id: "fixtures", kind: "halyard.section@1", label: "Fixtures", start: "e0", end: `e${entries.length - 1}` }] : [],
  actions: entries.map((e, i) => ({ id: `go-e${i}`, kind: "open", label: e.label, to: e.path, scope: { level: "block", target: `e${i}` } })),
};
pages.set(menu.path, menu);

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });

/** An in-memory Halyard server over the fixtures. */
async function fixtures(input: RequestInfo | URL): Promise<Response> {
  const u = new URL(String(input), location.href);
  switch (u.pathname) {
    case "/demo/shell":
      return json({ halyard: "2.1", title: "Fixtures", home: "/s/eng/dashboard", menu: menu.path } satisfies Shell);
    case "/demo/page": {
      const path = u.searchParams.get("path") ?? "";
      const p = pages.get(path) ?? pages.get(path.split("?")[0]!);
      return p ? json(structuredClone(p)) : json({ code: "not_found", detail: `No fixture at ${path}.` }, 404);
    }
    case "/demo/stream":
      return new Response(null, { status: 204 });
    case "/demo/submit":
      return json({ outcome: "refused", refused: [{ code: "forbidden", detail: "The fixture demo stores nothing." }] });
  }
  return json({ code: "not_found" }, 404);
}

const app = document.querySelector("halyard-app")!;
app.routing = "hash";
// `?vision=safe` shows the colour vision palette with slot shapes.
app.renderers = registerComponents(new Renderers(), { colorVision: new URLSearchParams(location.search).get("vision") === "safe" ? "safe" : "standard" });
app.fetch = fixtures as typeof fetch;
app.footer = () => html`<hyc-theme-switch></hyc-theme-switch>`;
app.server = "/demo";
