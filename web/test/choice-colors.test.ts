import { Renderers } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { paletteCSS } from "../src/palette";
import { registerComponents } from "../src/register";
import { choiceToken, T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("choice colour tokens", () => {
  it("define both properties the core hook reads for every slot", () => {
    const css = paletteCSS();
    for (let s = 0; s <= 12; s++) {
      expect(css).toMatch(new RegExp(`--hyc-s${s}-bg: #[0-9a-f]{6};`));
      expect(css).toMatch(new RegExp(`--hyc-s${s}-fg: #[0-9a-f]{6};`));
    }
  });

  it("map a value to the slot token of its first entry, out of range to slot 0, no swatch and other values to none", () => {
    const colors = [
      { value: "open", color: { slot: 2, of: 5 } },
      { value: "open", color: { slot: 3, of: 5 } },
      { value: "odd", color: { slot: 13, of: 5 } },
      { value: "big", color: { slot: 2, of: 13 } },
      { value: "bare" },
    ] as never;
    expect(choiceToken(colors, "open")).toBe("hyc-s2");
    expect(choiceToken(colors, "odd")).toBe("hyc-s0");
    expect(choiceToken(colors, "big")).toBe("hyc-s0");
    expect(choiceToken(colors, "bare")).toBeNull();
    expect(choiceToken(colors, "done")).toBeNull();
  });

  it("read at most 200 entries", () => {
    const colors = Array.from({ length: 201 }, (_, i) => ({ value: `v${i}`, color: { slot: 7, of: 8 } })) as never;
    expect(choiceToken(colors, "v199")).toBe("hyc-s7");
    expect(choiceToken(colors, "v200")).toBeNull();
  });
});

describe("choice-colors@1", () => {
  it("is claimed in caps and draws no box", () => {
    const r = registerComponents(new Renderers());
    expect(r.caps).toContain(T.choiceColors);
  });

  it("colours the chosen value and follows a pick", async () => {
    const { app } = await mount(fixturePage("widgets/input-choice-colors.json"));
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(true);
    expect(status.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-s2-bg)");
    expect(status.style.getPropertyValue("--hy-choice-fg")).toBe("var(--hyc-s2-fg)");
    expect(app.querySelector(".hy-decor")).toBeNull();
    status.value = "done";
    status.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(app);
    expect(status.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-s7-bg)");
  });

  it("keeps the colour on a read-only input", async () => {
    const { app } = await mount(fixturePage("widgets/input-choice-colors.json"));
    const prio = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:prio"]')!;
    expect(prio.disabled).toBe(true);
    expect(prio.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-s8-bg)");
  });

  it("ignores an entry for a value the choices do not have", async () => {
    const page = fixturePage("widgets/input-choice-colors.json");
    page.blocks[1]!.props!["value"] = "gone";
    page.blocks[1]!.decor = [{ name: T.choiceColors, props: { colors: [{ value: "gone", color: { slot: 8, of: 8 } }] } }];
    const { app } = await mount(page);
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(false);
    expect([...status.options].map((o) => o.value)).not.toContain("gone");
  });

  it("colours nothing for a value without an entry", async () => {
    const page = fixturePage("widgets/input-choice-colors.json");
    page.blocks[1]!.props!["value"] = "open";
    page.blocks[1]!.decor = [{ name: T.choiceColors, props: { colors: [{ value: "done", color: { slot: 7, of: 8 } }] } }];
    const { app } = await mount(page);
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(false);
  });
});
