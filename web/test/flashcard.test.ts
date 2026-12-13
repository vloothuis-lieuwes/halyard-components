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

  it("turns on a flip, and shows the side of a new card without a turn", async () => {
    const page: Page = fixturePage("widgets/flashcard.json");
    const { app, server } = await mount(page);
    const still = (): boolean => card(app, "card:7").classList.contains("hyc-flashcard--still");
    const back = (): boolean => card(app, "card:7").classList.contains("hyc-flashcard--back");
    card(app, "card:7").querySelector<HTMLElement>(".hyc-card")!.click();
    await settle(app);
    const el = card(app, "card:7");
    expect([back(), still()]).toEqual([true, false]);
    // The answer brings another card in the same block.
    const next = structuredClone(page);
    next.position = "p2";
    next.blocks[0]!.props = { front: "de nier", back: "the kidney" };
    server.pages[page.path] = next;
    card(app, "card:7").querySelector<HTMLElement>('[data-action="knew"]')!.click();
    await settle(app);
    expect(card(app, "card:7")).toBe(el);
    expect(el.querySelector(".hyc-card-front .hyc-card-text")!.textContent).toContain("de nier");
    expect([back(), still()]).toEqual([false, true]);
    expect(buttons(el)).toEqual([]);
    el.querySelector<HTMLElement>(".hyc-card")!.click();
    await settle(app);
    expect([back(), still()]).toEqual([true, false]);
  });

  it("shows alt when the image does not load or may not be loaded", async () => {
    const page: Page = fixturePage("widgets/flashcard.json");
    page.blocks[0]!.props = { ...page.blocks[0]!.props, image: "/files/heart.png", alt: "A heart" };
    page.blocks[1]!.props = { ...page.blocks[1]!.props, image: "https://evil.example/x.png", alt: "A lung" };
    const { app } = await mount(page, new FakeServer(), { asset: (p) => `http://localhost/h${p}` });
    const alt = (id: string): string | undefined => card(app, id).querySelector(".hyc-card-back .hyc-card-alt")?.textContent;
    expect(alt("card:7")).toBeUndefined();
    expect(alt("card:8")).toBe("A lung");
    card(app, "card:7").querySelector("img")!.dispatchEvent(new Event("error"));
    await settle(app);
    expect(card(app, "card:7").querySelector("img")).toBeNull();
    expect(alt("card:7")).toBe("A heart");
  });

  it("ignores the keys of its actions while the front shows", async () => {
    const page: Page = fixturePage("widgets/flashcard.json");
    page.actions![0]!.key = "w";
    const { app, server } = await mount(page);
    const row = app.querySelector<HTMLElement>('[data-hy-id="card:7"]')!;
    const press = async (): Promise<void> => {
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "w", bubbles: true, cancelable: true }));
      await settle(app);
    };
    row.focus();
    await press();
    expect(server.submits).toHaveLength(0);
    card(app, "card:7").querySelector<HTMLElement>(".hyc-card")!.click();
    await settle(app);
    await press();
    expect(server.submits.map((s) => [s.action, s.subject])).toEqual([["knew", "card:7"]]);
  });

  it("hides the row's own menu, which holds the actions on both sides", async () => {
    const { app } = await mount(fixturePage("widgets/flashcard.json"));
    // The stylesheet hides it by this selector.
    expect(app.querySelectorAll(".hy-row:has(> .hy-content .hyc-flashcard) > .hy-menu")).toHaveLength(2);
  });
});
