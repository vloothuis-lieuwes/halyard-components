import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseTime } from "../src/vocab";

const cases: { value: string; millis?: number }[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../fixtures/dates/instants.json"), "utf8"),
);

it.each(cases)("parses $value consistently across clients", ({ value, millis }) => {
  expect(parseTime(value)).toBe(millis ?? null);
});
