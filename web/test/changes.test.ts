import { afterEach, describe, expect, it } from "vitest";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (e: Element | null | undefined): string => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("changes@1 (vocabulary 11.13)", () => {
  it("draws a captioned table of field, value now and new value, then the input, and applies the chosen rows with preconditions", async () => {
    const { app, server } = await mount(fixturePage("widgets/item-review-changes.json"));
    const table = app.querySelector(".hyc-changes table")!;
    expect(text(table.querySelector("caption"))).toBe("V-0142 Chatbot Klantcontact");
    expect([...table.querySelectorAll("thead th")].map(text)).toEqual(["Field", "Now", "New"]);
    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows.map((r) => r.getAttribute("data-change"))).toEqual(["term", "special", "basis", "dpia"]);
    expect(text(rows[0]!.querySelector("del"))).toBe("3 months");
    expect(text(rows[0]!.querySelector("ins"))).toBe("30 days after closing");
    expect(text(rows[0]!.querySelector(".hy-visually-hidden"))).toBe("removed:");
    // An empty value reads as "empty", not a blank cell, and is not struck.
    expect(text(rows[2]!.querySelector("td .hyc-change-empty"))).toBe("empty");
    expect(rows[2]!.querySelector("del")).toBeNull();

    // The input follows the table, in block order.
    const block = app.querySelector('[data-hy-block="chg"]')!;
    const input = app.querySelector('[data-hy-input="in:apply"]')!;
    expect(input).not.toBeNull();
    expect(block.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const apply = [...app.querySelectorAll<HTMLButtonElement>("button")].find((b) => text(b) === "Apply changes")!;
    apply.click();
    await settle(app);
    const s = server.submits.at(-1)!;
    expect(s.action).toBe("apply");
    expect(s.values?.["apply"]).toEqual(["term", "special", "basis", "dpia"]);
    expect(s.preconditions).toEqual({ term: "a1", special: "b1", basis: "c1", dpia: "d1" });
  });

  it("cuts long values and removes bidi controls", async () => {
    const page = fixturePage("widgets/item-review-changes.json");
    const chg = page.blocks.find((b) => b.id === "chg")!;
    chg.props = { rows: [{ key: "k", label: "L\u202eabel", from: "x".repeat(3000), to: "a\nb" }] };
    const { app } = await mount(page);
    const row = app.querySelector(".hyc-changes tbody tr")!;
    expect(text(row.querySelector("th"))).toBe("Label");
    expect([...text(row.querySelector("del"))]).toHaveLength(2000);
    expect(text(row.querySelector("ins"))).toBe("a b");
  });
});
