import { PageSession, ProblemError, SubmitDropped, type Page, type Problem, type SessionOptions, type StreamState, type SubmitQueue } from "@sourcehaven/halyard";
import { shallowRef, type ShallowRef } from "vue";
import type { AppClient } from "./context";

/** Turns an error into a problem for display. */
export function asProblem(e: unknown): Problem {
  if (e instanceof SubmitDropped) return { code: "not_sent", detail: `Not sent (${e.reason}): an earlier change failed or the page changed.` };
  return e instanceof ProblemError ? e.problem : { code: "unavailable", detail: e instanceof Error ? e.message : String(e) };
}

/** The reactive view of one {@link PageSession}. */
export interface LiveState {
  page: Page | null;
  problems: Problem[];
  warnings: Problem[];
  gone: Problem | null;
  pending: number;
  stream: StreamState;
  focus: { id: string } | null;
  error: Problem | null;
}

const empty = (): LiveState => ({ page: null, problems: [], warnings: [], gone: null, pending: 0, stream: "idle", focus: null, error: null });

/**
 * One live page: a {@link PageSession}, its reactive state and its stream.
 * `pause` closes the stream and keeps the page, as for a hidden browser tab
 * (design 7); `resume` fetches the page again and reopens the stream.
 */
export class LivePage {
  readonly state: ShallowRef<LiveState> = shallowRef(empty());
  private watching: AbortController | null = null;
  private loading: AbortController | null = null;
  private closed = false;

  constructor(
    private readonly client: AppClient,
    readonly session: PageSession,
  ) {
    session.subscribe((s) => {
      if (this.closed) return;
      const f = s.takeFocus();
      this.state.value = {
        page: s.page,
        problems: s.problems,
        warnings: s.warnings,
        gone: s.gone,
        pending: s.pending.length,
        stream: s.stream,
        focus: f ? { id: f } : this.state.value.focus,
        error: null,
      };
    });
  }

  /** Builds a live page for path. Its submits go through queue, which the window shares (core 7.3). */
  static open(queue: SubmitQueue, path: string, opts: SessionOptions): LivePage {
    return new LivePage(queue.client as AppClient, new PageSession(queue, path, opts));
  }

  get path(): string {
    return this.session.path;
  }

  /** Fetches the page. Resolves false when it failed; the error is in the state. */
  async load(): Promise<boolean> {
    this.loading?.abort();
    const ctl = new AbortController();
    this.loading = ctl;
    try {
      await this.session.load(ctl.signal);
      return true;
    } catch (e) {
      if (ctl.signal.aborted || this.closed) return false;
      this.state.value = { ...this.state.value, error: asProblem(e) };
      return false;
    }
  }

  /** Opens the stream, when the client streams and the page is not gone. */
  watch(): void {
    if (this.closed || !this.client.stream || this.session.gone || this.watching) return;
    const ctl = new AbortController();
    this.watching = ctl;
    void this.session.watch(ctl.signal).finally(() => {
      if (this.watching === ctl) this.watching = null;
    });
  }

  /** Closes the stream and keeps the page. */
  pause(): void {
    this.watching?.abort();
    this.watching = null;
  }

  /** Fetches the page again and reopens the stream. */
  async resume(): Promise<void> {
    if (this.closed || this.session.gone) return;
    if (await this.load()) this.watch();
  }

  /** Stops everything; the page is no longer used. */
  close(): void {
    this.closed = true;
    this.loading?.abort();
    this.pause();
    this.session.close();
  }
}
