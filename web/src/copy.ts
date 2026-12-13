import { validPath } from "@sourcehaven/halyard";
import type { ActionClient, Renderers } from "@sourcehaven/halyard/lit";
import { t } from "./i18n";
import * as v from "./vocab";

/** The most characters copy@1 copies (vocabulary 19). */
export const MAX_COPY = 4096;

/** A run of tabs and line breaks. */
const BREAKS = /[\t-\r\u0085\u2028\u2029]+/g;
/** Control characters, bidi controls and characters that draw nothing and could hide data. The zero-width joiners stay. */
const HIDDEN =
  /[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;

/** How many characters s has, as people count them in a limit: code points. */
const length = (s: string): number => [...s].length;

/**
 * What a client copies for a copy@1 text: one line, without control, bidi
 * and invisible characters. Null when nothing is left, or when s has more
 * than {@link MAX_COPY} characters: a longer text is never cut, as a part of
 * it may mean something else.
 */
export function copyText(s: string): string | null {
  if (s.length > 2 * MAX_COPY || length(s) > MAX_COPY) return null;
  const out = s.replace(/\p{Cs}/gu, "\ufffd").replace(HIDDEN, "").replace(BREAKS, " ").replace(/^ +| +$/g, "");
  return out || null;
}

/** The web address of page path in this app, as its own routing makes it, or null when it has none on this site. */
export function pageAddress(path: string, client: ActionClient): string | null {
  const href = validPath(path) ? client.href(path) : null;
  if (href === null || !URL.canParse(href, location.href)) return null;
  const u = new URL(href, location.href);
  if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return null;
  u.username = u.password = "";
  return u.href.length <= MAX_COPY ? u.href : null;
}

/** What copy@1 copies on this client: the page's address, else the text, else nothing. */
export function copied(p: v.CopyV1, client: ActionClient): string | null {
  return pageAddress(p.path, client) ?? copyText(p.text);
}

/** What the notice says was copied: all of a short text; the start, the end and the length of a longer one. */
export function copiedNotice(s: string): string {
  const all = [...s];
  if (all.length <= 120) return t("copied", s);
  return t("copiedLong", all.length, `${all.slice(0, 80).join("")} … ${all.slice(-30).join("")}`);
}

/** Says that nothing was copied, with the text to select when it fits. */
function notCopied(s: string): string {
  return length(s) <= 300 ? t("copyYourself", s) : t("copyFailed");
}

/** Writes s to the clipboard. Call it inside the user's click. */
async function write(s: string): Promise<boolean> {
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (!clipboard) return copyCommand(s);
  try {
    await clipboard.writeText(s);
    return true;
  } catch {
    // The user or the browser said no: do not try another way.
    return false;
  }
}

/** Copies s with the browser's old copy command, for a page without https, where there is no clipboard API. */
function copyCommand(s: string): boolean {
  let set = false;
  const put = (e: ClipboardEvent): void => {
    if (!e.clipboardData) return;
    e.clipboardData.setData("text/plain", s);
    e.preventDefault();
    e.stopImmediatePropagation();
    set = true;
  };
  document.addEventListener("copy", put, true);
  try {
    return document.execCommand("copy") && set;
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", put, true);
  }
}

/** Registers the action kind copy@1 (vocabulary 19). */
export function registerCopy(r: Renderers): void {
  r.action(
    v.T.copy,
    v.decodeCopyV1,
    (it) => {
      const s = copied(it.props, it);
      if (s !== null) void write(s).then((ok) => it.notice(ok ? copiedNotice(s) : notCopied(s)));
    },
    { offers: (p, client) => copied(p, client) !== null },
  );
}
