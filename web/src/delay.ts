import { onBeforeUnmount, ref, watch, type Ref, type WatchSource } from "vue";

/** Pending indicator timings, as in rela's SPA (docs/data-entry.md "Loading and saving feedback"). */
export const PENDING = {
  /** The navigation progress bar appears after this. */
  navDelayMs: 250,
  navMinMs: 300,
  /** A button's "Saving…" label appears after this. */
  actionDelayMs: 500,
  actionMinMs: 400,
} as const;

/**
 * Returns a flag that turns on once source has been true for delay ms, and
 * stays on for at least min ms. A fast operation never shows it.
 */
export function useDelayed(source: WatchSource<boolean>, delay: number, min: number): Ref<boolean> {
  const shown = ref(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let since = 0;
  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  watch(
    source,
    (on) => {
      clear();
      if (on) {
        if (shown.value) return;
        timer = setTimeout(() => {
          shown.value = true;
          since = Date.now();
        }, delay);
      } else if (shown.value) {
        const left = min - (Date.now() - since);
        if (left <= 0) shown.value = false;
        else timer = setTimeout(() => (shown.value = false), left);
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(clear);
  return shown;
}
