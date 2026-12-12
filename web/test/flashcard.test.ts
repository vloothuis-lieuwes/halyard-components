import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const card = (app: Element, id: string): HTMLElement => app.querySelector<HTMLElement>(`[data-hy-block="${id}"]`)!;
const buttons = (el: Element): string[] => [...el.querySelectorAll(".hy-actions [data-action]")].map((b) => b.getAttribute("data-action") ?? "");

describe("halyard-components.flashcard@1", () => {
  it("shows the front with its hint and no actions until flipped", async () => {
    const { app } = await mount(fixturePage("widgets/flashcard.json"));
    const c = card(app, "card:7");
    expect(c.classList.contains("hyc-flashcard--back")).toBe(false);
    expect(c.querySelector(".hyc-card-front strong")!.textContent).toBe("hart");
    expect(c.querySelector(".hyc-card-hint")!.textContent).toBe("Think first, then flip.");
    expect(c.querySelector(".hyc-card-back")!.hasAttribute("inert")).toBe(true);
    expect(c.querySelector(".hyc-card")!.getAttribute("aria-pressed")).toBe("false");
    expect(buttons(c)).toEqual([]);
  });

  it("flips on a click and shows the block's actions, sending nothing", async () => {
    const { app, server } = await mount(fixturePage("widgets/flashcard.json"));
    card(app, "card:7").querySelector<HTMLElement>(".hyc-card")!.click();
    await settle(app);
    const c = card(app, "card:7");
    expect(c.classList.contains("hyc-flashcard--back")).toBe(true);
    expect(c.querySelector(".hyc-card-front")!.hasAttribute("inert")).toBe(true);
    expect(buttons(c)).toEqual(["knew", "notyet"]);
    expect(server.submits).toHaveLength(0);
    c.querySelector<HTMLElement>('[data-action="knew"]')!.click();
    await settle(app);
    expect(server.submits.map((s) => [s.action, s.subject])).toEqual([["knew", "card:7"]]);
  });

  it("flips with Space and Enter on the focused card", async () => {
    const { app } = await mount(fixturePage("widgets/flashcard.json"));
    const key = (k: string): void => {
      card(app, "card:7").querySelector(".hyc-card")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    };
    key(" ");
    await settle(app);
    expect(card(app, "card:7").classList.contains("hyc-flashcard--back")).toBe(true);
    key("Enter");
    await settle(app);
    expect(card(app, "card:7").classList.contains("hyc-flashcard--back")).toBe(false);
  });

  it("starts on the back when flipped, with the actions", async () => {
    const { app } = await mount(fixturePage("widgets/flashcard.json"));
    const c = card(app, "card:8");
    expect(c.classList.contains("hyc-flashcard--back")).toBe(true);
    expect(buttons(c)).toEqual(["knew", "notyet"]);
  });

  it("loads only a server path as the image", async () => {
    const page: Page = fixturePage("widgets/flashcard.json");
    page.blocks[0]!.props = { ...page.blocks[0]!.props, image: "/files/heart.png", alt: "A heart" };
    page.blocks[1]!.props = { ...page.blocks[1]!.props, image: "https://evil.example/x.png" };
    const asset = (p: string): string => `http://localhost/h${p}`;
    const { app } = await mount(page, new FakeServer(), { asset });
    const img = card(app, "card:7").querySelector("img")!;
    expect(img.getAttribute("src")).toContain("/files/heart.png");
    expect(img.getAttribute("alt")).toBe("A heart");
    expect(card(app, "card:8").querySelector("img")).toBeNull();
  });
});
