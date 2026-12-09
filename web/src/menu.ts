import { currentEntry as coreCurrent, menuEntries, type Action, type Page, type Resolver } from "@sourcehaven/halyard";
import { T } from "./vocab.js";

/** Returns the entry action of a block of a menu page (core 10.6), or undefined when the block is no entry. */
export function entryAction(r: Resolver, id: string): Action | undefined {
  return menuEntries(r).find((e) => e.id === id)?.action;
}

/**
 * Returns the id of the current entry of a nav@1 page for the top screen's
 * path (core 10.6, vocabulary 11.1): only record@1 entries count. "" when
 * none matches.
 */
export function currentEntry(page: Page, r: Resolver, screen: string): string {
  const records = new Set(page.blocks.filter((b) => b.type === T.record).map((b) => b.id));
  return coreCurrent(menuEntries(r).filter((e) => records.has(e.id)), screen)?.id ?? "";
}
