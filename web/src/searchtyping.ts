/** How long a search box waits after the last key before it opens the query. */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * What the user typed in the search boxes of a lens that opens a query form
 * while the user types (core 6.5.1). Opening the query does not end the
 * typing: a box keeps what the user typed until the page's value matches it
 * or the box loses focus (core 10.1), so neither the page on view nor a
 * late reply writes an older value into the box.
 */
export class SearchTyping {
  private readonly typed = new Map<string, string>();
  private focused: string | null = null;
  private pending: { k: string; text: string; open: (text: string) => void } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** redraw draws the boxes again, such as the host's requestUpdate. */
  constructor(private readonly redraw: () => void) {}

  /** The text box k shows, given v, its value on the page on view. */
  shown(k: string, v: string): string {
    const t = this.typed.get(k);
    if (t === undefined) return v;
    if (this.pending?.k !== k && (t === v || this.focused !== k)) {
      this.typed.delete(k);
      return v;
    }
    return t;
  }

  /** The user typed text in box k; open sends it once the user stops typing. */
  input(k: string, text: string, open: (text: string) => void): void {
    this.typed.set(k, text);
    this.take();
    this.pending = { k, text, open };
    this.timer = setTimeout(() => this.flush(), SEARCH_DEBOUNCE_MS);
  }

  /**
   * Ends the pause and returns the text it would open, with its box, or
   * null when none runs. Another control of the same form sends it in its
   * own query, so neither change overwrites the other.
   */
  private take(): { k: string; text: string } | null {
    clearTimeout(this.timer);
    const p = this.pending;
    this.pending = null;
    return p && { k: p.k, text: p.text };
  }

  /**
   * Ends the pause and returns what the user typed in the boxes whose key
   * starts with prefix, by the rest of the key. Another control of the same
   * form sends these in its own query: they may still be in their pause or
   * on their way, and the page on view does not hold them yet.
   */
  claim(prefix: string): Record<string, string> {
    this.take();
    const out: Record<string, string> = {};
    for (const [k, t] of this.typed) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = t;
    return out;
  }

  /** Opens the pending text now, if any. */
  flush(): void {
    const p = this.pending;
    this.take();
    p?.open(p.text);
  }

  focus(k: string): void {
    this.focused = k;
  }

  /** Box k lost focus: its pending text opens now, and the box shows the page's value once the page matches or arrives. */
  blur(k: string): void {
    if (this.focused === k) this.focused = null;
    if (this.pending?.k === k) this.flush();
    this.redraw();
  }

  /** Stops a pending open, when the lens goes away. */
  dispose(): void {
    this.take();
  }
}
