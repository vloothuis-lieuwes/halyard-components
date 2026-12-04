/** Returns path without its query. */
export function pathOnly(p: string): string {
  const i = p.indexOf("?");
  return i < 0 ? p : p.slice(0, i);
}

/**
 * Where an external menu entry `href` opens (vocabulary 15): "same" for an
 * absolute path or an http(s) URL of this origin, "new" for another origin,
 * null for anything else, which the client ignores.
 */
export function externalTarget(href: string, origin: string): "same" | "new" | null {
  // Whitespace, backslashes, and control, format and line-separator characters make an entry go nowhere.
  if (!href || /[\s\\\p{Cc}\p{Cf}\u2028\u2029]/u.test(href)) return null;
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
 * Returns path as a link of this origin, or null when it is not an absolute
 * path, holds a backslash (also encoded) or a control character, or
 * resolves to another origin.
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
