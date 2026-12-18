import { html, nothing, type TemplateResult } from "lit";
import { guard } from "lit/directives/guard.js";
import { encode } from "uqr";

/** Keep the payload local and render it as plain text, never as markup. */
export function qrCode(value: string, label = ""): TemplateResult {
  return html`<figure class="hyc-qr">
    ${label ? html`<figcaption>${label}</figcaption>` : nothing}
    ${guard([value], () => {
      if (!value || value.length > 512 || new TextEncoder().encode(value).length > 512) return nothing;
      const { data, size } = encode(value, { ecc: "M", border: 4 });
      const path = data.map((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : "").join("")).join("");
      return html`<svg aria-hidden="true" viewBox=${`0 0 ${size} ${size}`} shape-rendering="crispEdges">
        <rect width="100%" height="100%" fill="white"></rect>
        <path d=${path} fill="black"></path>
      </svg>`;
    })}
    <span dir="auto">${value}</span>
  </figure>`;
}
