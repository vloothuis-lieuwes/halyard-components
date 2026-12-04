import { ref, watch, type Ref } from "vue";

/** The theme choices of the SPA's theme switch. */
export type Theme = "system" | "light" | "dark";

const KEY = "halyard-theme";

function stored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Applies a theme as the SPA does: class `light` or `dark` on the root element, none for system. */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement): void {
  root.classList.toggle("light", t === "light");
  root.classList.toggle("dark", t === "dark");
}

/** Returns the theme choice, kept in local storage and applied to the document. */
export function useTheme(): Ref<Theme> {
  const theme = ref<Theme>(stored());
  watch(
    theme,
    (t) => {
      applyTheme(t);
      try {
        if (t === "system") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, t);
      } catch {
        /* storage may be off */
      }
    },
    { immediate: true },
  );
  return theme;
}
