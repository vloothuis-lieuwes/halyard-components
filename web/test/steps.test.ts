import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const T = "halyard-components.steps@1";

/** item.json with a steps@1 block at the end. */
function withSteps(props: Record<string, unknown>): Page {
  const page = fixturePage("item.json");
  page.blocks.push({ id: "st", type: T, label: "Session", props });
  return page;
}

describe("halyard-components.steps@1", () => {
  it("draws the steps in order with their state, the current one marked", async () => {
    const { app } = await mount(
      withSteps({ steps: [{ label: "Proposed", state: "done" }, { label: "Discussing", state: "current" }, { label: "Decided", state: "next" }, { label: "Archived" }] }),
    );
    const bar = app.querySelector('.hy-steps[data-hy-block="st"]')!;
    expect(bar.getAttribute("aria-label")).toBe("Session");
    const items = [...bar.querySelectorAll(".hy-step")];
    expect(items.map((li) => text(li.querySelector(".hy-step-label")))).toEqual(["Proposed", "Discussing", "Decided", "Archived"]);
    expect(items.map((li) => [...li.classList].find((c) => c.startsWith("hy-step--")))).toEqual(["hy-step--done", "hy-step--current", "hy-step--next", "hy-step--todo"]);
    expect(items.map((li) => li.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
    expect(text(items[0]!.querySelector(".hy-step-mark"))).toBe("✓");
    expect(text(items[0]!.querySelector(".hy-visually-hidden"))).toBe("(done)");
    expect(text(items[2]!.querySelector(".hy-visually-hidden"))).toBe("(next)");
    expect(text(items[1]!.querySelector(".hy-step-mark"))).toBe("");
    expect(bar.querySelector(".hy-step-link")).toBeNull();
  });

  it("numbers the markers when numbered, and ticks done steps", async () => {
    const { app } = await mount(withSteps({ numbered: true, steps: [{ label: "Account", state: "done" }, { label: "Team", state: "current" }, { label: "Invite" }] }));
    expect([...app.querySelectorAll('[data-hy-block="st"] .hy-step-mark')].map(text)).toEqual(["✓", "2", "3"]);
  });

  it("makes a step with a valid path a link that opens it", async () => {
    const server = new FakeServer();
    const target = { ...fixturePage("item.json"), path: "/onboarding/team", title: "Team" };
    server.pages["/onboarding/team"] = target;
    const { app } = await mount(withSteps({ steps: [{ label: "Account", state: "done", path: "/onboarding/account" }, { label: "Team", state: "current", path: "/onboarding/team" }] }), server);
    // Memory routing has no URLs, so a link is a button.
    const links = [...app.querySelectorAll<HTMLElement>('[data-hy-block="st"] .hy-step-link')];
    expect(links).toHaveLength(2);
    links[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await settle(app);
    expect(server.fetched).toContain("/onboarding/team");
  });

  it("draws a step with a hostile path as text", async () => {
    const paths = ["javascript:alert(1)", "//evil.example/x", "https://evil.example/", "/\\evil", "relative/path", "/a\u0000b", "data:text/html,x", " /a", "/a\nb", ""];
    const { app } = await mount(withSteps({ steps: paths.map((path, i) => ({ label: `S${i}`, path })) }));
    const bar = app.querySelector('[data-hy-block="st"]')!;
    expect(bar.querySelectorAll(".hy-step")).toHaveLength(paths.length);
    expect(bar.querySelector(".hy-step-link")).toBeNull();
  });

  it("draws at most 50 steps and labels as text", async () => {
    const steps = Array.from({ length: 60 }, (_, i) => ({ label: i === 0 ? "<img src=x onerror=alert(1)>" : `S${i}` }));
    const { app } = await mount(withSteps({ steps }));
    const bar = app.querySelector('[data-hy-block="st"]')!;
    expect(bar.querySelectorAll(".hy-step")).toHaveLength(50);
    expect(bar.querySelector("img")).toBeNull();
    expect(text(bar.querySelector(".hy-step-label"))).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("halyard-components.thread@1 with steps", () => {
  it("draws leading steps above the conversation", async () => {
    const page = fixturePage("thread.json");
    page.blocks.unshift({ id: "st", type: T, label: "Session", props: { steps: [{ label: "Proposed", state: "current" }] } });
    const { app } = await mount(page);
    expect(app.querySelector(".hy-thread")).not.toBeNull();
    const lead = app.querySelector(".hy-thread > .hy-thread-lead")!;
    expect(lead.querySelector('.hy-steps[data-hy-block="st"]')).not.toBeNull();
    expect(app.querySelector(".hy-thread-scroll .hy-steps")).toBeNull();
  });

  it("falls back to the outline for steps after a message", async () => {
    const page = fixturePage("thread.json");
    page.blocks.push({ id: "st", type: T, label: "Session", props: { steps: [] } });
    const { app } = await mount(page);
    expect(app.querySelector(".hy-thread")).toBeNull();
  });
});

describe("form section navigation", () => {
  const page = (sections = ["address", "contact", "review"]): Page => ({
    halyard: "2.1", path: "/new", title: "Registration", position: "1",
    blocks: [
      { id: "steps", type: T, label: "Registration steps", props: { steps: ["Address", "Contact", "Review"].map((label) => ({ label })), sections } },
      ...["city", "phone", "note"].map((name) => ({ id: name, type: "halyard.input@1", label: name, props: { name, required: name === "city" } })),
    ],
    markup: [
      { id: "form", kind: "halyard.form@1", start: "steps", end: "note", label: "Register" },
      ...["address", "contact", "review"].map((id, i) => ({
        id, kind: "halyard.section@1", parent: "form", label: id, start: ["city","phone","note"][i]!, end: ["city","phone","note"][i]!,
      })),
    ],
    actions: [{ id: "save", label: "Save", kind: "submit", form: "form", scope: { level: "markup", target: "form" }, props: { "example.registration": true } }],
  });

  it("skips a hidden section, restores it when applicable and submits one form", async () => {
    const { app, server } = await mount(page(), new FakeServer(), {
      setup(a) {
        a.renderers.formPresentation("example.registration", (_, values) =>
          values.get("city") === "Utrecht" ? new Map() : new Map([["phone", "hidden"]]));
      },
    });
    const steps = () => [...app.querySelectorAll("hyc-section-wizard .hy-step-label")].map(text);
    expect(steps()).toEqual(["Address", "Review"]);
    const field = (name: string) => app.querySelector<HTMLInputElement>(`[data-hy-input="${name}"]`)!;
    const type = (name: string, value: string) => {
      field(name).value = value;
      field(name).dispatchEvent(new Event("input", { bubbles: true }));
    };
    type("city", "Utrecht");
    await settle(app);
    expect(steps()).toEqual(["Address", "Contact", "Review"]);
    const next = () => app.querySelector<HTMLButtonElement>("hyc-section-wizard .hy-buttons button:last-child")!.click();
    next();
    await settle(app);
    expect(document.activeElement).toBe(field("phone"));
    expect(text(app.querySelector('[aria-current="step"] .hy-step-label'))).toBe("Contact");
    type("phone", "123");
    next();
    await settle(app);
    expect(text(app.querySelector('hyc-section-wizard [role="status"]'))).toContain("Review");
    type("note", "hello");
    app.querySelector<HTMLButtonElement>("form > .hy-buttons button")!.click();
    await settle(app);
    expect(server.submits).toMatchObject([{ values: { city: "Utrecht", phone: "123", note: "hello" } }]);
  });

  it("reveals the first invalid section and moves focus to the error", async () => {
    const { app, server } = await mount(page());
    app.querySelectorAll<HTMLButtonElement>("hyc-section-wizard .hy-step-link")[2]!.click();
    await settle(app);
    expect(app.querySelector('[data-hy-id="address"]')?.hasAttribute("data-hyc-inactive")).toBe(true);
    app.querySelector<HTMLButtonElement>("form > .hy-buttons button")!.click();
    await settle(app);
    expect(server.submits).toHaveLength(0);
    expect(document.activeElement).toBe(app.querySelector('[data-hy-input="city"]'));
    expect(app.querySelector('[data-hy-id="address"]')?.hasAttribute("data-hyc-inactive")).toBe(false);
    app.querySelectorAll<HTMLButtonElement>("hyc-section-wizard .hy-step-link")[2]!.click();
    await settle(app);
    app.querySelector<HTMLButtonElement>("form > .hy-buttons button")!.click();
    await settle(app);
    expect(document.activeElement).toBe(app.querySelector('[data-hy-input="city"]'));
  });

  it("leaves all sections visible when a section reference is invalid or duplicated", async () => {
    const { app } = await mount(page(["address", "address", "bad"]));
    expect(app.querySelector("[data-hyc-inactive]")).toBeNull();
    expect(app.querySelectorAll(".hy-input")).toHaveLength(3);
  });
});
