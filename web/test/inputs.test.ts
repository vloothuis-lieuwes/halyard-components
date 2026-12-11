import type { Page } from "@sourcehaven/halyard";
import { getLocale, setLocale } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { registerInputs } from "../src/inputs";
import { fixturePage } from "./fixtures";
import { clickText, FakeServer, mount, settle } from "./harness";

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

describe("controls that replace core ones (spec 6.5)", () => {
  const before = getLocale();
  afterEach(() => setLocale(before));

  const page = (): Page => ({
    halyard: "2.1",
    path: "/v/1",
    title: "Verwerking",
    position: "1",
    blocks: [
      { id: "in:review", type: "halyard.input@1", label: "Periodieke review", props: { name: "review", input: "date", value: "2026-12-12" } },
      {
        id: "in:labels",
        type: "halyard.input@1",
        label: "Labels",
        props: { name: "labels", input: "multichoice", values: ["ops"], choices: ["Ops", "HR", "Financieel", "Gevoelig", "Extern"].map((l) => ({ value: l.toLowerCase(), label: l })) },
      },
    ],
    markup: [{ id: "f", kind: "halyard.form@1", label: "Gegevens", start: "in:review", end: "in:labels" }],
    actions: [{ id: "save", kind: "submit", label: "Opslaan", form: "f", scope: { level: "markup", target: "f" } }],
  });

  it("draws the date in the shell language and the labels as a list, and sends the core value forms", async () => {
    const server = new FakeServer();
    server.shell = { ...server.shell, lang: "nl", timeZone: "Europe/Amsterdam" };
    const { app } = await show2(page(), server);
    const date = app.querySelector<HTMLInputElement>("hyc-date-field input.hyc-date-text")!;
    expect(date.value).toBe("12-12-2026");
    // The core label names the field and the list button.
    expect(app.querySelector(`label[for="${date.id}"]`)!.textContent).toContain("Periodieke review");
    const trigger = app.querySelector<HTMLButtonElement>("hyc-multi-choice button.hyc-multi-trigger")!;
    expect(trigger.textContent).toContain("Ops");
    expect(app.querySelector(`#${trigger.getAttribute("aria-labelledby")!.split(" ")[0]}`)!.textContent).toContain("Labels");
    date.value = "24-12-2026";
    date.dispatchEvent(new Event("input", { bubbles: true }));
    date.dispatchEvent(new FocusEvent("blur"));
    trigger.click();
    await settle(app);
    const hr = app.querySelectorAll<HTMLInputElement>(".hyc-multi-panel input[type=checkbox]")[1]!;
    hr.checked = true;
    hr.dispatchEvent(new Event("input", { bubbles: true }));
    clickText(app, "button", "Opslaan");
    await settle(app);
    expect(server.submits[0]!.values).toEqual({ review: "2026-12-24", labels: ["ops", "hr"] });
  });

  it("does not send a date that is not one", async () => {
    const server = new FakeServer();
    server.shell = { ...server.shell, lang: "nl" };
    const { app } = await show2(page(), server);
    const date = app.querySelector<HTMLInputElement>("hyc-date-field input.hyc-date-text")!;
    date.value = "31-02-2026";
    date.dispatchEvent(new Event("input", { bubbles: true }));
    date.dispatchEvent(new FocusEvent("blur"));
    clickText(app, "button", "Opslaan");
    await settle(app);
    expect(server.submits).toEqual([]);
    expect(app.querySelector(".hy-error")!.textContent).toBe("Vul een geldige datum in.");
  });
});

const show2 = (page: Page, server: FakeServer) => mount(page, server);
