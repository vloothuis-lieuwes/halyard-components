import { html, LitElement, nothing } from "lit";
import { t } from "./i18n";
import type { StepsV1 } from "./vocab";

/** The sections remain in the one native form. Only their presentation
 * changes. The host still owns the inputs, validation and submission. */
class SectionWizard extends LitElement {
  static override properties = { config: { attribute: false }, label: { type: String } };
  declare config: StepsV1;
  declare label: string;
  private observer?: MutationObserver;
  private guard?: AbortController;
  private current = "";
  private visible: string[] = [];
  private managed = new Set<HTMLElement>();
  private invalid = new Set<HTMLElement>();

  protected override createRenderRoot() { return this; }

  override connectedCallback(): void {
    super.connectedCallback();
    const form = this.closest<HTMLFormElement>("form.hy-form");
    if (!form) return;
    this.guard = new AbortController();
    // A repeated submit can leave exactly the same error nodes in place.
    const recheck = () => queueMicrotask(() => { this.invalid.clear(); this.sync(); });
    form.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest(".hy-buttons")?.parentElement === form) recheck();
    }, { signal: this.guard.signal });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) recheck();
    }, { signal: this.guard.signal });
    this.observer = new MutationObserver((changes) => {
      if (changes.some((c) => !this.contains(c.target))) this.sync();
    });
    this.observer.observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "data-hy-id"] });
    queueMicrotask(() => this.sync());
  }

  override disconnectedCallback(): void {
    this.guard?.abort();
    this.observer?.disconnect();
    this.clear();
    super.disconnectedCallback();
  }

  protected override willUpdate(changes: Map<PropertyKey, unknown>): void {
    if (changes.has("config")) this.sync();
  }

  private clear(): void {
    for (const section of this.managed) section.removeAttribute("data-hyc-inactive");
    this.managed.clear();
    this.invalid.clear();
    this.visible = [];
    this.current = "";
  }

  private sync(): void {
    const form = this.closest<HTMLFormElement>("form.hy-form");
    if (!this.isConnected || !form || !this.config) return;
    const sections = new Map([...form.querySelectorAll<HTMLElement>(":scope > section.hy-markup[data-hy-id]")]
      .map((el) => [el.dataset.hyId!, el]));
    const ids = this.config.sections;
    if (form.querySelectorAll("hyc-section-wizard").length !== 1 || new Set(ids).size !== ids.length ||
        ids.some((id) => !id || !sections.has(id) || sections.get(id)!.contains(this))) {
      this.clear();
      this.requestUpdate();
      return;
    }
    const previous = this.current;
    const visible: string[] = [];
    const errors = new Set<HTMLElement>();
    let problem: HTMLElement | undefined;
    const managed = new Set<HTMLElement>();
    for (const id of ids) {
      const section = sections.get(id)!;
      managed.add(section);
      const inputs = [...section.querySelectorAll<HTMLElement>(".hy-input")];
      if (inputs.length && inputs.every((el) => el.hidden)) continue;
      visible.push(id);
      for (const el of inputs) {
        if (el.hidden || !el.classList.contains("hy-invalid")) continue;
        errors.add(el);
        if (!problem && !this.invalid.has(el)) {
          problem = el;
          this.current = id;
        }
      }
    }
    this.invalid = errors;
    if (!this.current) this.current = ids[this.config.steps.findIndex((s) => s.state === "current")] ?? "";
    if (!visible.includes(this.current)) {
      const at = ids.indexOf(this.current);
      this.current = visible.find((id) => ids.indexOf(id) > at) ?? visible.at(-1) ?? "";
    }
    for (const section of this.managed) if (!managed.has(section)) section.removeAttribute("data-hyc-inactive");
    this.managed = managed;
    for (const section of managed) section.toggleAttribute("data-hyc-inactive", section.dataset.hyId !== this.current);
    const changed = this.visible.length !== visible.length || visible.some((id, i) => this.visible[i] !== id);
    this.visible = visible;
    if (changed || previous !== this.current) this.requestUpdate();
    if (problem && previous !== this.current) problem.querySelector<HTMLElement>("input,select,textarea,button,[tabindex]")?.focus();
  }

  private go(id: string): void {
    if (!this.visible.includes(id)) return;
    this.current = id;
    this.sync();
    this.requestUpdate();
    const section = [...this.managed].find((s) => s.dataset.hyId === id);
    const first = section?.querySelector<HTMLElement>(".hy-input:not([hidden]) :is(input:not([disabled]),textarea,select,button,[tabindex])");
    first?.focus();
  }

  protected override render() {
    if (!this.config || this.visible.length < 2) return nothing;
    const at = this.visible.indexOf(this.current);
    const label = (id: string) => this.config.steps[this.config.sections.indexOf(id)]!.label;
    return html`<nav class="hy-steps" aria-label=${this.label || t("wizard")}>
      <ol class="hy-steps-list">${this.visible.map((id, i) => html`
        <li class="hy-step ${id === this.current ? "hy-step--current" : ""}">
          <button type="button" class="hy-step-link" aria-current=${id === this.current ? "step" : nothing} @click=${() => this.go(id)}>
            <span class="hy-step-mark" aria-hidden="true">${i + 1}</span><span class="hy-step-label">${label(id)}</span>
          </button>
        </li>`)}
      </ol>
      <span class="hy-visually-hidden" role="status">${t("stepPosition", at + 1, this.visible.length, label(this.current))}</span>
      <div class="hy-buttons">
        <button type="button" ?disabled=${at === 0} @click=${() => this.go(this.visible[at - 1]!)}>${t("previous")}</button>
        <button type="button" ?disabled=${at === this.visible.length - 1} @click=${() => this.go(this.visible[at + 1]!)}>${t("nextStep")}</button>
      </div>
    </nav>`;
  }
}

if (!customElements.get("hyc-section-wizard")) customElements.define("hyc-section-wizard", SectionWizard);
