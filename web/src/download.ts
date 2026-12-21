import { validPath } from "@sourcehaven/halyard";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { t } from "./i18n";
import * as v from "./vocab";

/** The most characters of a download@1 name (vocabulary 13). */
export const MAX_FILE_NAME = 255;

/** Control, bidi and invisible characters, and line breaks. */
const HIDDEN =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;

/**
 * A download@1 name as the client uses it (vocabulary 19.2): the part after
 * the last path separator, without control, bidi and invisible characters,
 * at most {@link MAX_FILE_NAME} characters. "" when nothing usable is left,
 * so the browser takes the name the server sends.
 */
export function fileName(s: string): string {
  const last = s.split(/[/\\:]/).pop() ?? "";
  const out = [...last.replace(/\p{Cs}/gu, "").replace(HIDDEN, "")].slice(0, MAX_FILE_NAME).join("").trim();
  return out === "." || out === ".." ? "" : out;
}

/** Whether the client offers a download@1 with these props: a path it may follow. */
export function downloadable(p: v.DownloadV1): boolean {
  return validPath(p.path) && !p.path.includes("#");
}

/** Paths whose fetch runs now, so a second activation does not fetch again. */
const running = new Set<string>();

/** Registers the action kind download@1 (vocabulary 19.2). */
export function registerDownload(r: Renderers): void {
  r.action(
    v.T.download,
    v.decodeDownloadV1,
    (it) => {
      const p = it.props;
      if (!downloadable(p) || running.has(p.path)) return;
      running.add(p.path);
      it.download(p.path, fileName(p.name) || undefined)
        .catch(() => it.notice(t("downloadFailed")))
        .finally(() => running.delete(p.path));
    },
    { offers: downloadable },
  );
}
