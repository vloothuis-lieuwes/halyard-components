import { canonical, isQueryForm, type Action, type Page } from "@sourcehaven/halyard";
import { pathOnly } from "./app";
import { T } from "./vocab";

/** Reports whether a is a query form with both `view` and `anchor` inputs: the period control of a calendar. */
export function isPeriodForm(a: Action): boolean {
  const names = new Set((a.form ?? []).map((i) => i.name));
  return isQueryForm(a) && names.has("view") && names.has("anchor");
}

/** Reports whether a only reopens the page's own path with another query, such as previous and next period. */
export function isSamePageNav(a: Action, page: Page): boolean {
  return !a.submit && !!a.to && !(a.form?.length) && !a.to.includes("{") && pathOnly(a.to) === pathOnly(page.path) && a.to !== page.path;
}

/** Reports whether a is drawn as a thread's composer: a main submit with one longtext input (vocabulary 5). */
export function isComposer(a: Action): boolean {
  const f = a.form ?? [];
  return !!a.submit && a.weight === "main" && f.length === 1 && f[0]!.type === "longtext";
}

/**
 * Returns the ids of the page actions the lens draws itself, so the page
 * header leaves them out: the calendar's period controls, the thread's
 * composer, and every page action of a menu.
 */
export function claimedActions(lens: string, page: Page): Set<string> {
  const acts = (page.actions ?? []).filter((a) => a.scope.level === "page");
  switch (canonical(lens)) {
    case T.calendar:
      return new Set(acts.filter((a) => isPeriodForm(a) || isSamePageNav(a, page)).map((a) => a.id));
    case T.thread: {
      const c = acts.find(isComposer);
      return new Set(c ? [c.id] : []);
    }
    case T.menu:
      return new Set(acts.map((a) => a.id));
  }
  return new Set();
}
