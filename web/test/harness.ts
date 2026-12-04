import type { Outcome, Page, Shell, Submit } from "@sourcehaven/halyard";
import { Renderers, type FileTransport } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { registerComponents } from "../src/register";

/** An in-memory Halyard server for tests: pages by path, recorded submits and fetches. */
export class FakeServer {
  pages: Record<string, Page> = {};
  shell: Shell = { halyard: "2.1", title: "Test", home: "/", nav: [] };
  submits: Submit[] = [];
  fetched: string[] = [];
  answer: (s: Submit) => Promise<Outcome> = async () => ({ outcome: "stored" });

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const u = new URL(String(input));
    const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
    switch (u.pathname) {
      case "/h/shell":
        return json(this.shell);
      case "/h/page": {
        const path = u.searchParams.get("path") ?? "";
        this.fetched.push(path);
        const p = this.pages[path] ?? this.pages[path.split("?")[0]!];
        return p ? json({ ...p, path }) : json({ code: "not_found" }, 404);
      }
      case "/h/stream":
        // Static pages: the tests drive changes themselves.
        return new Response(null, { status: 204 });
      case "/h/submit": {
        const s = JSON.parse(String(init?.body)) as Submit;
        this.submits.push(s);
        return json(await this.answer(s));
      }
    }
    return json({ code: "not_found" }, 404);
  };
}

/** Waits until the app and its pages settle. */
export async function settle(app: HalyardAppElement): Promise<void> {
  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await app.updateComplete;
  }
}

/** Options of {@link mount}. */
export interface MountOptions {
  files?: FileTransport | null;
  asset?: (path: string) => string | null;
  setup?: (app: HalyardAppElement) => void;
}

/**
 * Mounts `<halyard-app>` with these renderers on page, served by server
 * (a new one by default), in memory routing. The page becomes the home.
 */
export async function mount(page: Page, server = new FakeServer(), opts: MountOptions = {}): Promise<{ app: HalyardAppElement; server: FakeServer }> {
  ensureDialogs();
  server.pages[page.path] = page;
  server.shell = { ...server.shell, home: page.path };
  const app = document.createElement("halyard-app");
  app.routing = "memory";
  app.renderers = registerComponents(new Renderers());
  app.fetch = server.fetch as typeof fetch;
  if (opts.files !== undefined) app.files = opts.files;
  if (opts.asset) app.asset = opts.asset;
  opts.setup?.(app);
  app.server = "http://localhost/h";
  document.body.append(app);
  await settle(app);
  return { app, server };
}

/** happy-dom has no modal dialogs; opening one sets `open`. */
function ensureDialogs(): void {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
}

/** Clicks the first element matching selector whose text, trimmed, is text; throws when there is none. */
export function clickText(root: ParentNode, selector: string, text: string): void {
  const el = [...root.querySelectorAll<HTMLElement>(selector)].find((x) => x.textContent?.trim() === text);
  if (!el) throw new Error(`no ${selector} with text ${text}`);
  el.click();
}
