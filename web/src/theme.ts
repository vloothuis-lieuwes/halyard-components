import { html, LitElement, type TemplateResult } from "lit";
import { t as text, type TextId } from "./i18n";

/** The theme choices of the theme switch. */
export type Theme = "system" | "light" | "dark";

/** The local storage key of the theme choice. It holds only "light" or "dark"; "system" removes it. */
export const THEME_KEY = "halyard-theme";

/** The stored theme choice, or "system". */
export function storedTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Applies a theme: class `light` or `dark` on the root element, none for system. */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement): void {
  root.classList.toggle("light", t === "light");
  root.classList.toggle("dark", t === "dark");
}

/** Stores and applies a theme choice. */
export function setTheme(t: Theme): void {
  applyTheme(t);
  try {
    if (t === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, t);
  } catch {
    /* storage may be off */
  }
}

const LABELS: Record<Theme, TextId> = { system: "themeSystem", light: "themeLight", dark: "themeDark" };

/**
 * A three-way theme switch: system, light, dark. It applies the stored
 * choice when it connects. Put it in the sidebar with `<halyard-app>`'s
 * `footer`: `app.footer = () => html\`<hyc-theme-switch></hyc-theme-switch>\``.
 */
export class ThemeSwitchElement extends LitElement {
  private theme: Theme = storedTheme();

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    applyTheme(this.theme);
  }

  private choose(t: Theme): void {
    this.theme = t;
    setTheme(t);
    this.requestUpdate();
  }

  protected override render(): TemplateResult {
    return html`<div class="hy-theme hy-segmented" role="group" aria-label=${text("theme")}>
      ${(Object.keys(LABELS) as Theme[]).map(
        (t) => html`<button type="button" class="hy-theme-option" aria-pressed=${this.theme === t ? "true" : "false"} @click=${() => this.choose(t)}>${text(LABELS[t])}</button>`,
      )}
    </div>`;
  }
}

if (!customElements.get("hyc-theme-switch")) customElements.define("hyc-theme-switch", ThemeSwitchElement);
