// Source tests import the components before tree shaking. Check the
// shipped library in a fresh registry too, using Lit's Node DOM shim.
import assert from "node:assert/strict";
await import(process.argv[2] ?? "../dist/halyard-components.js");

for (const tag of ["hyc-lane-add", "hyc-cell-edit", "hyc-follow", "hyc-date-field", "hyc-md-editor"]) {
  assert.ok(customElements.get(tag), `Missing custom element in production build: ${tag}`);
}
