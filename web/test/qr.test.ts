import { afterEach, expect, it } from "vitest";
import { T } from "../src/vocab";
import { mount } from "./harness";

afterEach(() => document.body.replaceChildren());

async function renderCode(value: string) {
  const { app } = await mount({
    halyard: "2.1", title: "Test", path: "/join", position: "v1", lens: T.item, subject: "session",
    blocks: [{ id: "join", type: T.qr, label: "Join", props: { value } }],
  });
  return app.querySelector(".hyc-qr")!;
}

it("renders an inline QR with readable, inert text and a white quiet zone", async () => {
  const value = "https://example.org/?q=<img>&a=é";
  const code = await renderCode(value);
  expect(code.querySelector("span")?.textContent).toBe(value);
  expect(code.querySelector("figcaption")?.textContent).toBe("Join");
  expect(code.querySelector("img, a")).toBeNull();
  expect(code.querySelector("svg rect")?.getAttribute("fill")).toBe("white");
  expect(code.querySelector("svg path")?.getAttribute("d")).toMatch(/^M4 4h1/);
});

it("limits QR generation by UTF-8 bytes and keeps the full value readable", async () => {
  expect((await renderCode("é".repeat(256))).querySelector("svg")).toBeTruthy();
  const value = "é".repeat(257);
  const code = await renderCode(value);
  expect(code.querySelector("svg")).toBeNull();
  expect(code.querySelector("span")?.textContent).toBe(value);
  expect((await renderCode("")).querySelector("svg")).toBeNull();
});
