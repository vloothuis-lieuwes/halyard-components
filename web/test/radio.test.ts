import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { parseRadio } from "../src/radio";
import { fixturePage } from "./fixtures";
import { clickText, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const radios = (app: Element): HTMLInputElement[] => [...app.querySelectorAll<HTMLInputElement>(".hyc-radio input[type=radio]")];
const checked = (app: Element): string => text(app.querySelector(".hyc-radio-option:has(input:checked) .hyc-radio-label"));

/** input-radio.json, changed by edit. */
function radioPage(edit: (p: Page) => void = () => {}): Page {
  const page = fixturePage("widgets/input-radio.json");
  edit(page);
  return page;
}

describe("parseRadio", () => {
  it("keeps a choice value and drops anything else", () => {
    expect(parseRadio(" b ", ["a", "b"])).toBe("b");
    expect(parseRadio("x", ["a", "b"])).toBe("");
    expect(parseRadio("a,b", ["a", "b"])).toBe("");
  });
});

describe("halyard-components.radio", () => {
  it("shows every choice as a radio in one labelled group", async () => {
    const { app } = await mount(radioPage());
    const group = app.querySelector(".hyc-radio")!;
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(app.querySelector(`#${group.getAttribute("aria-labelledby")}`)!.textContent).toContain("Your answer");
    expect(radios(app).map((r) => r.value)).toEqual(["a", "b", "c", "d"]);
    expect(new Set(radios(app).map((r) => r.name)).size).toBe(1);
    expect(checked(app)).toBe("Testosterone");
  });

  it("gives each input its own group name", async () => {
    const { app } = await mount(
      radioPage((p) => {
        const second = structuredClone(p.blocks[1]!);
        second.id = "in:answer2";
        second.props!["name"] = "answer2";
        p.blocks.push(second);
        p.markup![0]!.end = "in:answer2";
      }),
    );
    expect(new Set(radios(app).map((r) => r.name)).size).toBe(2);
  });

  it("keeps a click at once in an autosave form", async () => {
    const { app, server } = await mount(radioPage());
    const r = radios(app).find((x) => x.value === "c")!;
    r.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    r.click();
    await settle(app);
    expect(server.submits.at(-1)?.values).toEqual({ answer: "c" });
  });

  it("does not keep an arrow-key change until focus leaves the group", async () => {
    const { app, server } = await mount(radioPage());
    const [a, , c] = radios(app);
    c!.focus();
    c!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    // A browser checks the next radio on an arrow key without a pointer press.
    c!.checked = true;
    c!.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(app);
    expect(server.submits).toHaveLength(0);
    a!.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
    await settle(app);
    expect(server.submits.at(-1)?.values).toEqual({ answer: "c" });
  });

  it("keeps an arrow-key change on Space", async () => {
    const { app, server } = await mount(radioPage());
    const c = radios(app)[2]!;
    c.focus();
    c.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(app);
    expect(server.submits).toHaveLength(0);
    c.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    c.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
    await settle(app);
    expect(server.submits.at(-1)?.values).toEqual({ answer: "c" });
  });

  it("reads an initial value that is not a choice as none", async () => {
    const { app } = await mount(radioPage((p) => (p.blocks[1]!.props!["value"] = "x")));
    expect(radios(app).some((r) => r.checked)).toBe(false);
  });

  it("shows a read-only radio as a list with the chosen value marked (core 6.5)", async () => {
    const { app } = await mount(radioPage((p) => (p.blocks[1]!.props!["readonly"] = true)));
    expect(radios(app)).toHaveLength(0);
    expect([...app.querySelectorAll(".hyc-radio-readonly li")].map((li) => text(li.querySelector(".hyc-radio-label")))).toEqual([
      "Progesterone",
      "Testosterone",
      "Oestrogen",
      "A pituitary hormone",
    ]);
    expect(text(app.querySelector(".hyc-radio-chosen"))).toBe("Testosterone (chosen)");
  });

  it("sends the chosen value with a main submit", async () => {
    const { app, server } = await mount(radioPage((p) => (p.actions![0] = { ...p.actions![0]!, commit: undefined, touches: undefined })));
    const r = radios(app).find((x) => x.value === "a")!;
    r.click();
    await settle(app);
    clickText(app, "button", "Save");
    await settle(app);
    expect(server.submits.at(-1)?.values).toEqual({ answer: "a" });
  });
});
