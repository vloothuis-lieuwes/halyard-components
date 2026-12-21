import { it, expect } from "vitest";
import { render } from "lit";
import type { Page } from "@sourcehaven/halyard";
import type { Host } from "@sourcehaven/halyard/lit";
import { commentContent } from "../src/mark-content";

it("shows only the matching passage comment and clears missing messages", () => {
  const page = { blocks: [
    { type: "halyard-components.message@1", id: "first", props: { mark: "cm:a", text: "Other" } },
    { type: "halyard-components.message@1", id: "second", props: { mark: "cm:b", markdown: "**Reply**" } },
  ] } as unknown as Page;
  const root = document.createElement("div");
  const show = (id: string) => render(commentContent(page, id, {} as Host), root);
  show("cm:b");
  expect(root.querySelector("strong")?.textContent).toBe("Reply");
  expect(root.textContent).not.toContain("Other");
  show("cm:a");
  expect(root.textContent).toBe("Other");
  show("cm:missing");
  expect(root.textContent).toBe("");
});
