import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@sourcehaven/halyard";

/** One vocabulary fixture: a page with its expected outline and lens check. */
export interface Fixture {
  file: string;
  name: string;
  page: Page;
  outline: string;
  check: string;
}

const dir = join(import.meta.dirname, "..", "..", "fixtures");

/** Loads every fixture in `../fixtures`. */
export function loadFixtures(): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((file) => ({ file, ...(JSON.parse(readFileSync(join(dir, file), "utf8")) as Omit<Fixture, "file">) }));
}

/** Returns a fresh copy of the named fixture's page. */
export function fixturePage(file: string): Page {
  const f = loadFixtures().find((x) => x.file === file);
  if (!f) throw new Error(`no fixture ${file}`);
  return structuredClone(f.page);
}
