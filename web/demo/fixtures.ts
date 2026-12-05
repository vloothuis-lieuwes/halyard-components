/*
 * The vocabulary fixtures in the full app, without a server: an in-memory
 * fetch serves each passing fixture page at its path, with the sidebar
 * fixture in the sidebar region of the shell. Submits are refused. For
 * looking at the renderers: `npm run demo` and open /fixtures.html.
 */
import type { Page, Shell } from "@sourcehaven/halyard";
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { html } from "lit";
import { registerComponents } from "../src/index";
import "../src/style.css";
import "../src/theme";

const files = import.meta.glob<{ page: Page; check: string; name: string }>("../../fixtures/*.json", { eager: true, import: "default" });
const TAGS: Record<string, string> = { high: "orange", low: "green", doing: "blue", done: "green", ready: "gray", bug: "red", review: "purple" };
const pages = new Map<string, Page>();
const nav: Shell["nav"] = [];
for (const f of Object.values(files)) {
  if (f.check !== "ok") continue;
  const p = structuredClone(f.page);
  // Show coloured field tags: the fixtures send no fieldColors, so the demo adds them by value.
  for (const b of p.blocks) {
    const fields = (b.props as { fields?: { field: string; value: string }[] } | undefined)?.fields ?? [];
    const fieldColors = fields.filter((x) => TAGS[x.value.toLowerCase()]).map((x) => ({ field: x.field, color: TAGS[x.value.toLowerCase()] }));
    if (fieldColors.length) b.props = { ...(b.props as object), fieldColors };
  }
  pages.set(p.path, p);
  pages.set(p.path.split("?")[0]!, p);
  if (!p.path.endsWith("_side")) nav.push({ label: f.name.split(":")[0]!, path: p.path, group: "Fixtures" });
}

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });

/** An in-memory Halyard server over the fixtures. */
async function fixtures(input: RequestInfo | URL): Promise<Response> {
  const u = new URL(String(input), location.href);
  switch (u.pathname) {
    case "/demo/shell":
      return json({ halyard: "2.1", title: "Fixtures", home: "/s/eng/dashboard", regions: [{ id: "nav", type: "halyard-components.sidebar@1", path: "/s/eng/_side" }], nav });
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
app.renderers = registerComponents(new Renderers());
app.fetch = fixtures as typeof fetch;
app.footer = () => html`<hyc-theme-switch></hyc-theme-switch>`;
app.server = "/demo";
