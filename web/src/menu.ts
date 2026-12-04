import { canonical, type Action, type Page, type Resolver } from "@sourcehaven/halyard";
import { pathOnly } from "./app";
import { firstNavigation } from "./context";
import { decodeMenuitemV1, T } from "./vocab";

/** Returns the first navigation action of a block: a block action with `to`, no submit and no form (vocabulary 11.1). */
export function entryAction(r: Resolver, id: string): Action | undefined {
  return firstNavigation(r.blockActions(id).filter((a) => a.scope.level === "block"));
}

function matches(path: string, prefix: string): boolean {
  return !!prefix && (path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : prefix + "/"));
}

/**
 * Returns the id of the current `menuitem@1` of a menu page for the top
 * screen's path: the entry whose `current` prefix (or the path of its
 * navigation action) matches, the longest prefix first, then the first
 * entry (vocabulary 11.1). "" when none matches.
 */
export function currentEntry(page: Page, r: Resolver, screen: string): string {
  const path = pathOnly(screen);
  let best = "";
  let len = -1;
  for (const b of page.blocks) {
    if (canonical(b.type) !== T.menuitem) continue;
    let prefix = decodeMenuitemV1(b.props).value.current;
    if (!prefix) {
      const a = entryAction(r, b.id);
      const to = a ? r.fill(a, b.id) : null;
      prefix = to ? pathOnly(to) : "";
    }
    if (matches(path, prefix) && prefix.length > len) {
      best = b.id;
      len = prefix.length;
    }
  }
  return best;
}
