import { validPath, type Page } from "@sourcehaven/halyard";
import { computed, inject, ref, type ComputedRef, type InjectionKey, type Ref } from "vue";

/** How a path opens: as a screen on top of the stack, in place of the top, or as a new stack bottom. */
export type OpenMode = "drill" | "replace" | "reset";

/** Uploads and downloads against the server base (design 5, vocabulary 4). */
export interface FileTransport {
  /** Uploads one file; resolves to the upload id the form sends as the value. */
  upload(file: File, signal?: AbortSignal): Promise<string>;
  /** Fetches path under the server base with the user's credentials and saves it as name, or the server's name. */
  download(path: string, name?: string): Promise<void>;
}

/**
 * What the app shell gives every page it hosts: links, navigation, the
 * path of the top screen, uploads and downloads, page fetches for the
 * relation picker, and the unsaved-edits register. {@link HalyardApp}
 * provides it; a page drawn without it gets {@link standaloneServices}.
 */
export interface AppServices {
  /** Returns the href of a path, so a link opens in a new tab on cmd-click, or undefined when there is none. */
  href(path: string): string | undefined;
  /** Opens path. */
  open(path: string, mode?: OpenMode): void;
  /** The path of the top screen. */
  current: ComputedRef<string>;
  /** Uploads and downloads, or null when the shell has none. */
  files: FileTransport | null;
  /** Fetches a page, for example the relation picker's source. Null when the shell cannot. */
  fetchPage: ((path: string, signal?: AbortSignal) => Promise<Page>) | null;
  /** Ids of forms with unsaved edits. A form adds its id while dirty and removes it when closed. */
  dirty: Ref<Set<string>>;
  /** Asks the user to confirm leaving to an external URL. Resolves true to open it. */
  confirmExternal(url: string): boolean;
  /** Returns the URL of a server path for an image, loaded with the user's credentials, or undefined when there is none. */
  asset(path: string): string | undefined;
}

/** Injection key of {@link AppServices}. */
export const appKey: InjectionKey<AppServices> = Symbol("halyard-app");

/** Services for a page drawn outside {@link HalyardApp}: hash links and the given navigate. */
export function standaloneServices(navigate?: (path: string) => void): AppServices {
  return {
    href: (p) => (validPath(p) ? `#${p}` : undefined),
    open: (p) => navigate?.(p),
    current: computed(() => ""),
    files: null,
    fetchPage: null,
    dirty: ref(new Set<string>()),
    confirmExternal,
    asset: () => undefined,
  };
}

/** Asks the user, with the full URL, whether to open an external link. */
export function confirmExternal(url: string): boolean {
  return typeof window !== "undefined" && window.confirm(`Open this link outside the app?\n\n${url}`);
}

/** Returns the app services, or standalone ones. */
export function useApp(): AppServices {
  return inject(appKey, null) ?? standaloneServices();
}

/** Reports whether a click should open in place: a plain left click with no modifier. Otherwise the browser handles the link. */
export function plainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** Returns path without its query. */
export function pathOnly(p: string): string {
  const i = p.indexOf("?");
  return i < 0 ? p : p.slice(0, i);
}

/**
 * Returns a file transport for a Halyard base URL. Uploads go through
 * upload, such as `HalyardClient.upload` (core 11.1); downloads fetch
 * `{base}{path}` with fetchFn, which carries the credentials, and save the
 * answer as a file (vocabulary 4).
 */
export function fileTransport(
  base: string,
  fetchFn: typeof fetch,
  upload: (file: File, signal?: AbortSignal) => Promise<string>,
): FileTransport {
  const root = base.replace(/\/+$/, "");
  return {
    upload,
    async download(path, name) {
      if (!validPath(path)) throw new Error("download: bad path");
      const res = await fetchFn(root + path, { headers: { Accept: "*/*" } });
      if (!res.ok) throw new Error(`download failed: ${res.status}`);
      const blob = await res.blob();
      saveBlob(blob, name || dispositionName(res.headers.get("Content-Disposition")) || path.split("/").pop() || "download");
    },
  };
}

/** Returns the file name of a Content-Disposition header, or "". */
export function dispositionName(h: string | null): string {
  if (!h) return "";
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(h);
  if (star) {
    try {
      return sanitizeName(decodeURIComponent(star[1]!.trim().replace(/^"|"$/g, "")));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(h);
  return plain ? sanitizeName((plain[2] ?? plain[1] ?? "").trim()) : "";
}

function sanitizeName(n: string): string {
  return n.replace(/[\\/\p{Cc}\p{Cf}\u2028\u2029]/gu, "_").slice(0, 200);
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeName(name);
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** One command palette entry. */
export interface PaletteItem {
  id: string;
  label: string;
  group: string;
  icon?: string;
  hint?: string;
  run: () => void;
}

/**
 * Where an external menu entry `href` opens (vocabulary 15): "same" for an
 * absolute path or an http(s) URL of this origin, "new" for another origin,
 * null for anything else, which the client ignores.
 */
export function externalTarget(href: string, origin: string): "same" | "new" | null {
  if (!href || /[\s\\]/.test(href)) return null;
  if (href.startsWith("/")) return sameOriginPath(href, origin) === null ? null : "same";
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.origin !== origin) return "new";
  return sameOriginPath(u.pathname + u.search, origin) === null ? null : "same";
}

/**
 * Returns path as a link of this origin: `pathname + search` of
 * `new URL(path, origin)`, without any fragment. Null when it is not an
 * absolute path, holds a backslash (also encoded) or a control character,
 * or resolves to another origin (`//host`, `/\host`). Defence in depth on
 * top of the core path rules, so a server path never becomes an open
 * redirect.
 */
export function sameOriginPath(path: string, origin: string): string | null {
  if (!path.startsWith("/") || /[\\\u0000-\u001f\u007f]|%5c/i.test(path)) return null;
  let u: URL;
  try {
    u = new URL(path, origin);
  } catch {
    return null;
  }
  return u.origin === origin ? u.pathname + u.search : null;
}
