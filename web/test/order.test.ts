import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { parseOrder } from "../src/order";
import { fixturePage } from "./fixtures";
import { clickText, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const placed = (app: Element): string[] => [...app.querySelectorAll(".hyc-order-placed .hyc-order-label")].map(text);
const pool = (app: Element): string[] => [...app.querySelectorAll<HTMLButtonElement>(".hyc-order-pool button")].map(text);

/** input-order.json, with the input's value and form changed by edit. */
function orderPage(edit: (p: Page) => void = () => {}): Page {
  const page = fixturePage("widgets/input-order.json");
  edit(page);
  return page;
}

describe("parseOrder", () => {
  it("keeps choices in order, once each, and drops the rest", () => {
    expect(parseOrder("c, a ,b", ["a", "b", "c"])).toEqual(["c", "a", "b"]);
    expect(parseOrder("", ["a"])).toEqual([]);
    expect(parseOrder("a,a,x,,b", ["a", "b"])).toEqual(["a", "b"]);
  });
});

describe("halyard-components.order", () => {
  it("draws the placed choices numbered and the others as buttons", async () => {
    const { app } = await mount(orderPage());
    expect(placed(app)).toEqual(["Transcription"]);
    expect([...app.querySelectorAll(".hyc-order-n")].map(text)).toEqual(["1"]);
    expect(pool(app)).toEqual(["Translation", "mRNA leaves the nucleus", "The protein folds"]);
    const group = app.querySelector(".hyc-order")!;
    expect(group.getAttribute("role")).toBe("group");
    expect(app.querySelector(`#${group.getAttribute("aria-labelledby")}`)!.textContent).toContain("Steps");
    expect(app.querySelector(".hyc-order-pool button")!.getAttribute("aria-label")).toBe("Place Translation");
    expect(app.querySelector(".hyc-order-placed button")!.getAttribute("aria-label")).toBe("Take back Transcription, number 1");
  });

  it("places and takes back choices, and sends the order", async () => {
    const { app, server } = await mount(orderPage());
    clickText(app, ".hyc-order-pool button", "mRNA leaves the nucleus");
    await settle(app);
    clickText(app, ".hyc-order-pool button", "Translation");
    await settle(app);
    expect(placed(app)).toEqual(["Transcription", "mRNA leaves the nucleus", "Translation"]);
    // Focus stays in the list of choices to place.
    expect(document.activeElement?.textContent?.trim()).toBe("The protein folds");
    clickText(app, ".hyc-order-placed .hyc-order-label", "mRNA leaves the nucleus");
    await settle(app);
    expect(placed(app)).toEqual(["Transcription", "Translation"]);
    expect(pool(app)).toEqual(["mRNA leaves the nucleus", "The protein folds"]);
    clickText(app, "button", "Check");
    await settle(app);
    expect(server.submits[0]!.values).toEqual({ steps: "b,a" });
  });

  it("ignores unknown and repeated values in the initial value", async () => {
    const { app } = await mount(orderPage((p) => (p.blocks[1]!.props!["value"] = "d, x,d,a")));
    expect(placed(app)).toEqual(["The protein folds", "Translation"]);
  });

  it("keeps each change in an autosave form", async () => {
    const { app, server } = await mount(
      orderPage((p) => {
        p.actions![0] = { ...p.actions![0]!, commit: "change", touches: ["steps"] };
      }),
    );
    clickText(app, ".hyc-order-pool button", "The protein folds");
    await settle(app);
    expect(server.submits.at(-1)?.values).toEqual({ steps: "b,d" });
  });

  it("shows a read-only order as its placed choices, without controls (core 6.5)", async () => {
    const { app } = await mount(orderPage((p) => (p.blocks[1]!.props!["readonly"] = true)));
    expect(placed(app)).toEqual(["Transcription"]);
    expect(app.querySelector(".hyc-order-pool")).toBeNull();
    expect(app.querySelector(".hyc-order button")).toBeNull();
  });
});
