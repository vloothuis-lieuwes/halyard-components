/*
 * One gallery story in the full app (see gallery/README.md). The gallery
 * server runs behind the demo proxy; `?base=/story/<name>&path=<page>`
 * picks the story's server and first page, for example
 * /gallery.html?base=/demo&path=/board.
 */
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { registerComponents } from "../src/index";
import "../src/style.css";
import "../src/theme";
import { pickTheme } from "./pick-theme";

// `&theme=<name>` draws the story in a theme: atlas or a file in themes/.
pickTheme({ fromURL: true });

const q = new URLSearchParams(location.search);
const base = q.get("base") ?? "/fixtures";
// Only the gallery's own bases; the app checks the page path itself.
if (!/^\/(demo|fixtures|widgets|story\/[a-z0-9-]+)$/.test(base)) throw new Error(`gallery: bad base ${base}`);
// Hash routing opens the page named by the URL fragment.
const path = q.get("path");
if (path && !location.hash) history.replaceState(null, "", `#${encodeURI(path)}`);

const app = document.querySelector("halyard-app")!;
app.routing = "hash";
app.renderers = registerComponents(new Renderers());
app.server = `/halyard${base}`;
