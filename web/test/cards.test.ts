import { afterEach, describe, expect, it } from "vitest";
import { fixturePage } from "./fixtures";
import { mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("cards", () => {
  it("draws outline pages with the card renderers", async () => {
    const { app } = await mount(fixturePage("outline.json"));
    expect(app.querySelectorAll("article.hy-block").length).toBeGreaterThan(0);
    expect(app.querySelector(".hy-unsupported")).toBeNull();
  });
});
