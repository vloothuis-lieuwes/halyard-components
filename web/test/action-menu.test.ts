import type { Action } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_MENU_HELP, menuHelp } from "../src/ui";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const exportAction = (id: string, label: string, help?: string): Action => ({
  id,
  kind: "halyard-components.download@1",
  label,
  ...(help ? { help } : {}),
  scope: { level: "markup", target: "sec:about" },
  props: { path: `/export/${id}`, menu: "Export" },
});

describe("action menus (vocabulary 15)", () => {
  it("show help as a second line that describes the entry, in a disclosure that Escape closes", async () => {
    const page = fixturePage("item.json");
    page.actions = [
      ...(page.actions ?? []),
      exportAction("pdf", "PDF", "In the house style"),
      exportAction("odt", "OpenDocument"),
    ];
    const { app } = await mount(page);
    const menu = app.querySelector<HTMLDetailsElement>("[data-menu='Export']")!;
    expect(menu).not.toBeNull();
    expect(menu.querySelector("[role='menu'], [aria-haspopup]")).toBeNull();
    const pdf = menu.querySelector<HTMLElement>("[data-action='pdf']")!;
    const help = pdf.querySelector(".hy-act-help")!;
    expect(help.textContent).toBe("In the house style");
    expect(pdf.getAttribute("aria-describedby")).toBe(help.id);
    expect(pdf.hasAttribute("title")).toBe(false);
    expect(menu.querySelector("[data-action='odt'] .hy-act-help")).toBeNull();

    menu.setAttribute("open", "");
    pdf.focus();
    pdf.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(app);
    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(menu.querySelector("summary"));
  });

  it("cleans help to one line and cuts a long one", () => {
    expect(menuHelp("a\nb\u202e c\u200b")).toBe("a b c");
    expect(menuHelp(undefined)).toBe("");
    const long = menuHelp("x".repeat(500));
    expect([...long]).toHaveLength(MAX_MENU_HELP);
    expect(long.endsWith("…")).toBe(true);
  });
});
