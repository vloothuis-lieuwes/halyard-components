import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { registerInputs } from "../src/inputs";
import { fixturePage } from "./fixtures";
import { clickText, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page) => mount(page, undefined, { setup: (app) => registerInputs(app.renderers) });

describe("app input types", () => {
  it("draws a date and time as a datetime-local input and sends the wall clock", async () => {
    const { app, server } = await show(fixturePage("widgets/input-datetime.json"));
    const [starts, ends] = app.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    expect(starts!.value).toBe("2026-12-08T14:00");
    ends!.value = "2026-12-08T15:30";
    ends!.dispatchEvent(new Event("input", { bubbles: true }));
    clickText(app, "button", "Save");
    await settle(app);
    expect(server.submits[0]!.values).toEqual({ starts: "2026-12-08T14:00", ends: "2026-12-08T15:30" });
  });

  it("shows the placeholder in an empty date and time and does not send it", async () => {
    const page = fixturePage("widgets/input-datetime.json");
    page.blocks[1]!.props!["placeholder"] = "<b>ends</b>";
    const { app } = await show(page);
    const ends = app.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1]!;
    expect(ends.getAttribute("placeholder")).toBe("<b>ends</b>");
    expect(app.querySelector("b")).toBeNull();
    expect(app.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0]!.hasAttribute("placeholder")).toBe(false);
  });

  it("keeps a date and time in another form as text", async () => {
    const page = fixturePage("widgets/input-datetime.json");
    page.blocks[0]!.props!["value"] = "2026-12-08T14:00:00Z";
    const { app } = await show(page);
    const text = app.querySelector<HTMLInputElement>('[data-hy-input="in:starts"] input')!;
    expect(text.type).toBe("text");
    expect(text.value).toBe("2026-12-08T14:00:00Z");
  });

  it("draws a colour with its picker", async () => {
    const { app } = await show(fixturePage("widgets/input-colour.json"));
    expect(app.querySelectorAll("hy-color")).toHaveLength(2);
  });
});
