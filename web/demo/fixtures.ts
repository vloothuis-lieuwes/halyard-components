/*
 * The vocabulary fixtures in the full app, without a server: an in-memory
 * client serves each passing fixture page at its path, with `menu.json` as
 * the side page of every screen. Submits are refused. For looking at the
 * renderers: `npm run demo` and open /fixtures.html.
 */
import type { Outcome, Page, Shell, Submit } from "@sourcehaven/halyard";
import { createApp, h } from "vue";
import type { AppClient } from "../src/context";
import { HalyardApp } from "../src/index";
import "../src/style.css";

const files = import.meta.glob<{ page: Page; check: string; name: string }>("../../fixtures/*.json", { eager: true, import: "default" });
const pages = new Map<string, Page>();
const nav: Shell["nav"] = [];
for (const f of Object.values(files)) {
  if (f.check !== "ok") continue;
  const p = { ...f.page, side: "/s/eng/_side" } as Page;
  pages.set(p.path, p);
  pages.set(p.path.split("?")[0]!, p);
  if (!p.path.endsWith("_side")) nav.push({ label: f.name.split(":")[0]!, path: p.path, group: "Fixtures" });
}

const client: AppClient = {
  async shell() {
    return { halyard: "2.1", title: "Fixtures", home: "/s/eng/dashboard", side: "/s/eng/_side", nav } as Shell;
  },
  async page(path) {
    const p = pages.get(path) ?? pages.get(path.split("?")[0]!);
    if (!p) throw Object.assign(new Error(`no fixture at ${path}`), { name: "ProblemError" });
    return structuredClone(p);
  },
  async submit(_s: Submit): Promise<Outcome> {
    return { outcome: "refused", refused: [{ code: "forbidden", detail: "The fixture demo stores nothing." }] };
  },
};

createApp({ render: () => h(HalyardApp, { client }) }).mount("#app");
