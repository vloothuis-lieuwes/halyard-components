import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { mount, settle } from "./harness";
import { INPUT_LAYOUT, parseLayout } from "../src/layout-editor";

afterEach(() => { document.body.innerHTML = ""; });

const initial = [{ id: "list", span: { slim: 12, expanded: 4 } }, { id: "detail", span: { slim: 12, expanded: 8 } }];
function fixture(value = JSON.stringify(initial), readonly = false): Page {
  return {
    halyard: "2.1", title: "Design", path: "/layout", position: "1",
    blocks: [{ id: "areas", type: "halyard.input@1", label: "Areas", props: {
      input: INPUT_LAYOUT, name: "layout", value, readonly,
      choices: ["list", "detail", "chart"].map((id) => ({ value: id, label: id.toUpperCase() })),
    } }],
    markup: [{ id: "form", kind: "halyard.form@1", label: "Layout", start: "areas", end: "areas" }],
    actions: [{ id: "save", label: "Save", kind: "submit", form: "form", scope: { level: "markup", target: "form" } }],
  };
}

function select(el: HTMLSelectElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("responsive group editor", () => {
  it("previews inherited spans and sends the structured draft after reordering", async () => {
    const { app, server } = await mount(fixture());
    const cells = () => [...app.querySelectorAll<HTMLButtonElement>(".hyc-layout-cell")];
    expect(cells().map((el) => el.style.gridColumn)).toEqual(["span 4", "span 8"]);
    select(app.querySelector(".hyc-layout-size")!, "compact");
    await settle(app);
    expect(cells().map((el) => el.style.gridColumn)).toEqual(["span 12", "span 12"]);
    const rows = () => app.querySelectorAll<HTMLElement>(".hyc-layout-row");
    select(rows()[1]!.querySelectorAll("select")[1]!, "drill");
    await settle(app);
    expect(cells()[1]!.textContent).toContain("Full screen");
    rows()[1]!.querySelector("button")!.click();
    await settle(app);
    expect(document.activeElement).toBe(cells()[0]);
    app.querySelector<HTMLButtonElement>(".hyc-layout > .hy-buttons button")!.click();
    await settle(app);
    expect(cells().map((el) => el.dataset.id)).toEqual(["detail", "list", "chart"]);
    app.querySelector<HTMLButtonElement>("form > .hy-buttons button")!.click();
    await settle(app);
    expect(JSON.parse(String(server.submits[0]?.values?.layout))).toEqual([
      { ...initial[1], presentation: { compact: "drill" } }, initial[0], { id: "chart" },
    ]);
  });

  it("keeps the original value on preview-only changes and leaves read-only groups intact", async () => {
    const { app, server } = await mount(fixture(undefined, true));
    select(app.querySelector(".hyc-layout-size")!, "medium");
    await settle(app);
    expect(app.querySelectorAll("fieldset:disabled")).toHaveLength(2);
    expect(app.querySelector(".hyc-layout > .hy-buttons")).toBeNull();
    expect(server.submits).toHaveLength(0);
  });

  it("restores edited selects when changing preview sizes", async () => {
    const { app } = await mount(fixture());
    const size = app.querySelector<HTMLSelectElement>(".hyc-layout-size")!;
    const span = app.querySelector<HTMLSelectElement>(".hyc-layout-row select")!;
    select(span, "5");
    await settle(app);
    select(size, "slim");
    await settle(app);
    expect(span.value).toBe("12");
    select(size, "wide");
    await settle(app);
    expect(span.value).toBe("5");
  });

  it("preserves unknown configuration verbatim", async () => {
    const text = '[{"id":"list","future":42}]';
    const { app } = await mount(fixture(text));
    expect(app.querySelector("textarea")?.value).toBe(text);
    expect(parseLayout('[{"id":"list","span":{"slim":13}}]', new Set(["list"]))).toBeNull();
    expect(parseLayout('[{"id":"list"},{"id":"list"}]', new Set(["list"]))).toBeNull();
    expect(parseLayout('[{"id":"absent"}]', new Set(["list"]))).toBeNull();
  });
});
